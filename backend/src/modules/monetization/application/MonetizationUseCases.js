const crypto = require('node:crypto');
const { withTransaction } = require('../../../shared/infrastructure/db');
const { Money } = require('../../../shared/kernel/Money');
const {
  ValidationError,
  NotFoundError,
  ConflictError,
  PolicyBlockedError,
} = require('../../../shared/kernel/DomainError');
const { domainEventBus } = require('../../../shared/kernel/DomainEventBus');
const { getPlatformPolicySnapshot, PHASES } = require('../domain/LifecyclePolicy');
const { getPaymentAdapter } = require('../infrastructure/PaymentGatewayPort');

function validateCoupon(db, { userId, code, baseMoney, purpose }) {
  const cleanCode = String(code || '').trim().toUpperCase();
  if (!cleanCode) {
    return { coupon: null, finalMoney: baseMoney, discountAmount: 0 };
  }
  const coupon = db.prepare('SELECT * FROM coupons WHERE UPPER(code) = ? AND is_active = 1').get(cleanCode);
  if (!coupon) {
    throw new ValidationError('كود الخصم غير صالح أو غير مفعّل.', 'INVALID_COUPON');
  }
  if (coupon.applies_to !== 'all' && coupon.applies_to !== purpose) {
    throw new ValidationError('كود الخصم غير مخصص لهذا النوع من الطلبات.', 'COUPON_WRONG_SCOPE');
  }
  if (coupon.expires_at && new Date(coupon.expires_at) < new Date()) {
    throw new ValidationError('انتهت صلاحية كود الخصم.', 'COUPON_EXPIRED');
  }
  if (coupon.used_count >= coupon.max_uses) {
    throw new ValidationError('تم استهلاك الحد الأقصى لكود الخصم.', 'COUPON_EXHAUSTED');
  }
  const alreadyUsed = db
    .prepare('SELECT id FROM coupon_redemptions WHERE coupon_id = ? AND user_id = ?')
    .get(coupon.id, userId);
  if (alreadyUsed) {
    throw new ConflictError('لقد استخدمت كود الخصم هذا مسبقاً.', 'COUPON_ALREADY_USED');
  }

  const finalMoney = baseMoney.applyDiscount({
    type: coupon.discount_type,
    value: coupon.discount_value,
  });
  const discountAmount = Math.round((baseMoney.amount - finalMoney.amount) * 100) / 100;
  return { coupon, finalMoney, discountAmount };
}

function getPlanPriceInCurrency(plan, currency) {
  if (currency === 'YER') return new Money(plan.price_yer ?? 0, 'YER');
  if (currency === 'SAR') return new Money(plan.price_sar ?? 0, 'SAR');
  return new Money(plan.price_monthly ?? 0, 'USD');
}

function getBadgeFeeInCurrency(policy, currency) {
  if (currency === 'YER') return new Money(policy.blueBadgeFeeYer, 'YER');
  if (currency === 'SAR') return new Money(policy.blueBadgeFeeSar, 'SAR');
  return new Money(policy.blueBadgeFeeUsd, 'USD');
}

function qualifyReferralIfAny(db, userId) {
  const ref = db
    .prepare("SELECT * FROM referrals WHERE referred_id = ? AND status = 'pending'")
    .get(userId);
  if (!ref) return;

  db.prepare("UPDATE referrals SET status = 'rewarded' WHERE id = ?").run(ref.id);
  domainEventBus.publish('REFERRAL_REWARDED', {
    referrerId: ref.referrer_id,
    referredId: userId,
    rewardValue: ref.reward_value,
  });
}

async function subscribeToPlanUseCase({
  db,
  user,
  planId,
  currency = 'YER',
  paymentMethod = 'manual_transfer',
  paymentRef = '',
  receiptMediaId = null,
  couponCode = '',
  idempotencyKey = null,
}) {
  if (idempotencyKey) {
    const existing = db
      .prepare('SELECT * FROM payment_transactions WHERE idempotency_key = ? AND user_id = ?')
      .get(idempotencyKey, user.id);
    if (existing) {
      return { payment: existing, idempotentReplay: true };
    }
  }

  const plan = db.prepare('SELECT * FROM subscription_plans WHERE id = ? AND is_active = 1').get(planId);
  if (!plan) throw new NotFoundError('باقة الاشتراك غير موجودة.');

  const baseMoney = getPlanPriceInCurrency(plan, currency);
  const { coupon, finalMoney, discountAmount } = validateCoupon(db, {
    userId: user.id,
    code: couponCode,
    baseMoney,
    purpose: 'subscription',
  });

  const policy = getPlatformPolicySnapshot(db);
  const isFreeEffective =
    finalMoney.amount === 0 || policy.monetizationPhase !== PHASES.PROVIDER_SUBSCRIPTION;

  let effectiveMethod = paymentMethod;
  let paymentStatus = 'approved';

  if (!isFreeEffective) {
    const adapter = getPaymentAdapter(paymentMethod);
    const gwRes = await adapter.initiate({
      amount: finalMoney.amount,
      currency: finalMoney.currency,
      paymentRef,
      receiptMediaId,
    });
    paymentStatus = gwRes.status;
  } else {
    effectiveMethod = 'free_promo';
    paymentStatus = 'completed';
  }

  const txKey = idempotencyKey || `SUB-${user.id}-${crypto.randomUUID()}`;
  const durationDays = plan.billing_cycle === 'annual' ? 365 : 30;

  return withTransaction(db, () => {
    const payRes = db
      .prepare(`
        INSERT INTO payment_transactions (
          user_id, purpose, target_id, amount, currency, discount_amount, coupon_id,
          payment_method, payment_ref, receipt_media_id, idempotency_key, status
        )
        VALUES (?, 'subscription', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        user.id,
        plan.id,
        finalMoney.amount,
        finalMoney.currency,
        discountAmount,
        coupon ? coupon.id : null,
        effectiveMethod,
        paymentRef || (isFreeEffective ? 'LAUNCH_PROMO' : ''),
        receiptMediaId || null,
        txKey,
        paymentStatus
      );
    const paymentId = Number(payRes.lastInsertRowid);

    if (coupon) {
      db.prepare('UPDATE coupons SET used_count = used_count + 1 WHERE id = ?').run(coupon.id);
      db.prepare(
        'INSERT INTO coupon_redemptions (coupon_id, user_id, payment_id, discount_applied) VALUES (?, ?, ?, ?)'
      ).run(coupon.id, user.id, paymentId, discountAmount);
    }

    const subStatus = isFreeEffective ? 'active' : 'pending';
    if (subStatus === 'active') {
      db.prepare("UPDATE provider_subscriptions SET status = 'cancelled' WHERE user_id = ? AND status = 'active'").run(
        user.id
      );
    }
    const subRes = db
      .prepare(`
        INSERT INTO provider_subscriptions (user_id, plan_id, status, payment_ref, starts_at, expires_at)
        VALUES (
          ?, ?, ?, ?,
          CASE WHEN ? = 'active' THEN datetime('now') ELSE NULL END,
          CASE WHEN ? = 'active' THEN datetime('now', '+' || ? || ' days') ELSE NULL END
        )
      `)
      .run(
        user.id,
        plan.id,
        subStatus,
        paymentRef || txKey,
        subStatus,
        subStatus,
        String(durationDays)
      );

    db.prepare('UPDATE payment_transactions SET target_id = ? WHERE id = ?').run(subRes.lastInsertRowid, paymentId);

    if (subStatus === 'active') {
      qualifyReferralIfAny(db, user.id);
    }

    return {
      paymentId,
      subscriptionId: Number(subRes.lastInsertRowid),
      status: subStatus,
      amount: finalMoney.amount,
      currency: finalMoney.currency,
      discountAmount,
    };
  });
}

async function requestBlueBadgeUseCase({
  db,
  user,
  currency = 'YER',
  paymentMethod = 'manual_transfer',
  paymentRef = '',
  receiptMediaId = null,
  couponCode = '',
  notes = '',
  idempotencyKey = null,
}) {
  if (!user.is_provider || user.kyc_status !== 'approved') {
    throw new PolicyBlockedError(
      'يجب اعتماد انضمامك كمقدم خدمة أولاً قبل طلب الشارة الزرقاء.',
      'ONBOARDING_REQUIRED_FOR_BADGE'
    );
  }
  if (user.blue_badge_status === 'active') {
    throw new ConflictError('الشارة الزرقاء مفعلة بالفعل في حسابك.');
  }

  const policy = getPlatformPolicySnapshot(db);
  if (policy.monetizationPhase === PHASES.LAUNCH_FREE) {
    throw new PolicyBlockedError(
      'في المرحلة الأولى المجانية حالياً لم يُفتح مسار طلب الشارة الزرقاء المدفوعة بعد؛ سيتم إتاحته في المرحلة الثانية.',
      'BADGE_PHASE_NOT_ACTIVE'
    );
  }

  const baseMoney = getBadgeFeeInCurrency(policy, currency);
  const { coupon, finalMoney, discountAmount } = validateCoupon(db, {
    userId: user.id,
    code: couponCode,
    baseMoney,
    purpose: 'blue_badge',
  });

  let effectiveMethod = paymentMethod;
  if (finalMoney.amount === 0) {
    effectiveMethod = 'free_promo';
  } else {
    const adapter = getPaymentAdapter(paymentMethod);
    await adapter.initiate({
      amount: finalMoney.amount,
      currency: finalMoney.currency,
      paymentRef,
      receiptMediaId,
    });
  }

  const txKey = idempotencyKey || `BADGE-${user.id}-${crypto.randomUUID()}`;
  return withTransaction(db, () => {
    const payRes = db
      .prepare(`
        INSERT INTO payment_transactions (
          user_id, purpose, amount, currency, discount_amount, coupon_id,
          payment_method, payment_ref, receipt_media_id, idempotency_key, status
        )
        VALUES (?, 'blue_badge', ?, ?, ?, ?, ?, ?, ?, ?, 'pending')
      `)
      .run(
        user.id,
        finalMoney.amount,
        finalMoney.currency,
        discountAmount,
        coupon ? coupon.id : null,
        effectiveMethod,
        paymentRef || (finalMoney.amount === 0 ? 'COUPON_100' : ''),
        receiptMediaId || null,
        txKey
      );
    const paymentId = Number(payRes.lastInsertRowid);

    if (coupon) {
      db.prepare('UPDATE coupons SET used_count = used_count + 1 WHERE id = ?').run(coupon.id);
      db.prepare(
        'INSERT INTO coupon_redemptions (coupon_id, user_id, payment_id, discount_applied) VALUES (?, ?, ?, ?)'
      ).run(coupon.id, user.id, paymentId, discountAmount);
    }

    const badgeRes = db
      .prepare(`
        INSERT INTO blue_badge_requests (user_id, payment_id, notes, status)
        VALUES (?, ?, ?, 'pending')
      `)
      .run(user.id, paymentId, String(notes || '').trim());

    db.prepare('UPDATE payment_transactions SET target_id = ? WHERE id = ?').run(badgeRes.lastInsertRowid, paymentId);
    db.prepare("UPDATE users SET blue_badge_status = 'pending' WHERE id = ?").run(user.id);

    return {
      badgeRequestId: Number(badgeRes.lastInsertRowid),
      paymentId,
      amount: finalMoney.amount,
      currency: finalMoney.currency,
      discountAmount,
      status: 'pending',
    };
  });
}

function decidePaymentUseCase({ db, paymentId, adminId, approved, reviewNote = '' }) {
  return withTransaction(db, () => {
    const payment = db.prepare('SELECT * FROM payment_transactions WHERE id = ?').get(paymentId);
    if (!payment) throw new NotFoundError('معاملة الدفع غير موجودة.');
    if (payment.status === 'approved' || payment.status === 'completed') {
      throw new ConflictError('تمت معالجة هذه الدفعة مسبقاً.');
    }

    const nextPayStatus = approved ? 'approved' : 'rejected';
    db.prepare(
      'UPDATE payment_transactions SET status = ?, reviewed_by_id = ?, review_note = ? WHERE id = ?'
    ).run(nextPayStatus, adminId, reviewNote, paymentId);

    if (payment.purpose === 'subscription' && payment.target_id) {
      if (approved) {
        const sub = db
          .prepare(`
            SELECT ps.*, sp.billing_cycle
            FROM provider_subscriptions ps
            JOIN subscription_plans sp ON sp.id = ps.plan_id
            WHERE ps.id = ?
          `)
          .get(payment.target_id);
        if (sub) {
          const days = sub.billing_cycle === 'annual' ? 365 : 30;
          db.prepare("UPDATE provider_subscriptions SET status = 'cancelled' WHERE user_id = ? AND status = 'active' AND id != ?")
            .run(payment.user_id, sub.id);
          db.prepare(
            "UPDATE provider_subscriptions SET status = 'active', starts_at = datetime('now'), expires_at = datetime('now', '+' || ? || ' days') WHERE id = ?"
          ).run(String(days), sub.id);
          qualifyReferralIfAny(db, payment.user_id);
        }
      } else {
        db.prepare("UPDATE provider_subscriptions SET status = 'cancelled' WHERE id = ?").run(payment.target_id);
      }
    } else if (payment.purpose === 'blue_badge' && payment.target_id) {
      const nextBadgeStatus = approved ? 'active' : 'none';
      const reqStatus = approved ? 'approved' : 'rejected';
      db.prepare(
        'UPDATE blue_badge_requests SET status = ?, reviewed_by_id = ?, decision_note = ? WHERE id = ?'
      ).run(reqStatus, adminId, reviewNote, payment.target_id);
      db.prepare(
        "UPDATE users SET blue_badge_status = ?, blue_badge_expires_at = CASE WHEN ? = 'active' THEN datetime('now', '+365 days') ELSE NULL END WHERE id = ?"
      ).run(nextBadgeStatus, nextBadgeStatus, payment.user_id);

      if (approved) {
        qualifyReferralIfAny(db, payment.user_id);
      }
    }

    domainEventBus.publish('PAYMENT_DECIDED', {
      userId: payment.user_id,
      purpose: payment.purpose,
      approved,
      reviewNote,
    });
    return { paymentId, status: nextPayStatus };
  });
}

module.exports = {
  validateCoupon,
  subscribeToPlanUseCase,
  requestBlueBadgeUseCase,
  decidePaymentUseCase,
  qualifyReferralIfAny,
};

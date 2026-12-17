const express = require('express');
const { z } = require('zod');
const { getDb } = require('../../../shared/infrastructure/db');
const { Money, SUPPORTED_CURRENCIES } = require('../../../shared/kernel/Money');
const { requireAuth } = require('../../../middleware/auth');
const { requireProvider } = require('../../../middleware/rbac');
const { validateBody } = require('../../../security/validation');
const { getPlatformPolicySnapshot } = require('../domain/LifecyclePolicy');
const {
  validateCoupon,
  subscribeToPlanUseCase,
  requestBlueBadgeUseCase,
} = require('../application/MonetizationUseCases');

const router = express.Router();

const checkoutSubSchema = z.object({
  planId: z.number().int().positive(),
  currency: z.enum(['YER', 'SAR', 'USD']).optional().default('YER'),
  paymentMethod: z
    .enum(['manual_transfer', 'onecash_api', 'jawali_api', 'kuraimi_api'])
    .optional()
    .default('manual_transfer'),
  paymentRef: z.string().trim().max(120).optional().default(''),
  receiptMediaId: z.number().int().positive().optional().nullable(),
  couponCode: z.string().trim().max(40).optional().default(''),
  idempotencyKey: z.string().trim().max(80).optional().nullable(),
});

const badgeReqSchema = z.object({
  currency: z.enum(['YER', 'SAR', 'USD']).optional().default('YER'),
  paymentMethod: z
    .enum(['manual_transfer', 'onecash_api', 'jawali_api', 'kuraimi_api'])
    .optional()
    .default('manual_transfer'),
  paymentRef: z.string().trim().max(120).optional().default(''),
  receiptMediaId: z.number().int().positive().optional().nullable(),
  couponCode: z.string().trim().max(40).optional().default(''),
  notes: z.string().trim().max(400).optional().default(''),
  idempotencyKey: z.string().trim().max(80).optional().nullable(),
});

const validateCouponSchema = z.object({
  code: z.string().trim().min(2).max(40),
  amount: z.number().min(0),
  currency: z.enum(['YER', 'SAR', 'USD']).optional().default('YER'),
  purpose: z.enum(['all', 'subscription', 'blue_badge', 'ad']).optional().default('subscription'),
});

// Public / Auth: Read active platform phase, fees & Yemeni payment accounts
router.get('/policy', (_req, res) => {
  const db = getDb();
  return res.json({
    success: true,
    data: {
      ...getPlatformPolicySnapshot(db),
      supportedCurrencies: SUPPORTED_CURRENCIES,
    },
  });
});

router.post('/coupons/validate', requireAuth, validateBody(validateCouponSchema), (req, res, next) => {
  try {
    const db = getDb();
    const { code, amount, currency, purpose } = req.validatedBody;
    const baseMoney = new Money(amount, currency);
    const result = validateCoupon(db, {
      userId: req.user.id,
      code,
      baseMoney,
      purpose,
    });
    return res.json({
      success: true,
      data: {
        valid: Boolean(result.coupon),
        originalAmount: baseMoney.amount,
        discountAmount: result.discountAmount,
        finalAmount: result.finalMoney.amount,
        currency: result.finalMoney.currency,
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.post(
  '/subscriptions/checkout',
  requireAuth,
  requireProvider,
  validateBody(checkoutSubSchema),
  async (req, res, next) => {
    try {
      const db = getDb();
      const result = await subscribeToPlanUseCase({
        db,
        user: req.user,
        ...req.validatedBody,
      });
      return res.status(201).json({ success: true, data: result });
    } catch (err) {
      return next(err);
    }
  }
);

router.post(
  '/blue-badge/request',
  requireAuth,
  requireProvider,
  validateBody(badgeReqSchema),
  async (req, res, next) => {
    try {
      const db = getDb();
      const result = await requestBlueBadgeUseCase({
        db,
        user: req.user,
        ...req.validatedBody,
      });
      return res.status(201).json({ success: true, data: result });
    } catch (err) {
      return next(err);
    }
  }
);

router.get('/referrals/my', requireAuth, (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(`
      SELECT r.id, r.status, r.reward_type AS rewardType, r.reward_value AS rewardValue, r.created_at AS createdAt,
             u.full_name AS referredName
      FROM referrals r
      JOIN users u ON u.id = r.referred_id
      WHERE r.referrer_id = ?
      ORDER BY r.id DESC
    `)
    .all(req.user.id);
  return res.json({
    success: true,
    data: {
      referralCode: req.user.referral_code || '',
      totalReferred: rows.length,
      rewardedCount: rows.filter((x) => x.status === 'rewarded').length,
      referrals: rows,
    },
  });
});

router.get('/payments/my', requireAuth, (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(`
      SELECT id, purpose, target_id AS targetId, amount, amount AS finalAmount, currency, discount_amount AS discountAmount,
             payment_method AS paymentMethod, payment_ref AS paymentRef, status, review_note AS reviewNote,
             created_at AS createdAt
      FROM payment_transactions
      WHERE user_id = ?
      ORDER BY id DESC
    `)
    .all(req.user.id);
  return res.json({ success: true, data: rows });
});

module.exports = router;

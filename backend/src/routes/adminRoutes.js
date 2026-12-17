const express = require('express');
const { z } = require('zod');
const { getDb } = require('../db/database');
const { withTransaction } = require('../shared/infrastructure/schemaV2');
const { requireAuth } = require('../middleware/auth');
const { requireRole, requirePermission } = require('../middleware/rbac');
const { validateBody } = require('../security/validation');
const { logSecurityEvent } = require('../security/auditLogger');
const { createNotification } = require('../services/notificationService');
const { PHASES, getPlatformPolicySnapshot } = require('../modules/monetization/domain/LifecyclePolicy');
const { decidePaymentUseCase } = require('../modules/monetization/application/MonetizationUseCases');
const { domainEventBus } = require('../shared/kernel/DomainEventBus');

const router = express.Router();

router.use(requireAuth, requireRole('admin'));

const userStatusSchema = z.object({ isActive: z.boolean() });
const kycDecisionSchema = z.object({
  kycStatus: z.enum(['approved', 'rejected']),
  isVerified: z.boolean().optional(),
  rejectionReason: z.string().trim().max(300).optional().default(''),
});
const blueBadgeDecisionSchema = z.object({
  status: z.enum(['approved', 'rejected', 'revoked', 'active']),
  decisionNote: z.string().trim().max(300).optional().default(''),
});
const categorySchema = z.object({
  nameAr: z.string().trim().min(2).max(80),
  nameEn: z.string().trim().min(2).max(80),
  descriptionAr: z.string().trim().max(300).optional().default(''),
  descriptionEn: z.string().trim().max(300).optional().default(''),
  iconName: z.string().trim().max(40).optional().default('category'),
  isSensitive: z.boolean().optional().default(false),
  isActive: z.boolean().optional().default(true),
  supportsRemote: z.boolean().optional().default(true),
  supportsOnsite: z.boolean().optional().default(true),
  requiresServiceApproval: z.boolean().optional().default(false),
});
const categoryRelationsSchema = z.object({
  relatedCategoryIds: z.array(z.number().int().positive()),
});
const proposalDecisionSchema = z.object({
  status: z.enum(['approved', 'merged', 'rejected']),
  targetCategoryId: z.number().int().positive().nullable().optional(),
  nameAr: z.string().trim().max(80).optional(),
  nameEn: z.string().trim().max(80).optional(),
  adminNote: z.string().trim().max(300).optional().default(''),
});
const serviceModerationSchema = z.object({
  moderationStatus: z.enum(['approved', 'pending_review', 'suspended', 'rejected']),
  isFeatured: z.boolean().optional(),
});
const planSchema = z.object({
  code: z.string().trim().min(2).max(30),
  nameAr: z.string().trim().min(2).max(60),
  nameEn: z.string().trim().min(2).max(60),
  priceMonthly: z.number().min(0).max(5000),
  priceYer: z.number().min(0).max(10000000).optional().default(0),
  priceSar: z.number().min(0).max(50000).optional().default(0),
  billingCycle: z.enum(['monthly', 'annual']).optional().default('monthly'),
  maxOffersPerMonth: z.number().int().min(1).max(10000),
  maxServices: z.number().int().min(1).max(1000),
  featuredPriority: z.number().int().min(0).max(10).optional().default(0),
  descriptionAr: z.string().trim().max(250).optional().default(''),
  descriptionEn: z.string().trim().max(250).optional().default(''),
});
const adCreateSchema = z.object({
  titleAr: z.string().trim().min(3).max(120),
  titleEn: z.string().trim().min(3).max(120),
  subtitleAr: z.string().trim().max(150).optional().default(''),
  subtitleEn: z.string().trim().max(150).optional().default(''),
  targetCity: z.string().trim().max(50).optional().default('الكل'),
  badgeText: z.string().trim().max(30).optional().default('مميّز'),
  colorHex: z.string().trim().regex(/^#[0-9A-Fa-f]{6}$/).optional().default('#1B6B3E'),
  status: z.enum(['pending', 'active', 'paused']).optional().default('active'),
});
const settingsUpdateSchema = z.object({
  monetizationPhase: z.enum([PHASES.LAUNCH_FREE, PHASES.BADGE_MONETIZATION, PHASES.PROVIDER_SUBSCRIPTION]).optional(),
  blueBadgeFeeYer: z.number().min(0).max(1000000).optional(),
  blueBadgeFeeUsd: z.number().min(0).max(1000).optional(),
  blueBadgeFeeSar: z.number().min(0).max(5000).optional(),
  subscriptionMonthlyYer: z.number().min(0).max(1000000).optional(),
  subscriptionMonthlyUsd: z.number().min(0).max(1000).optional(),
  requireServiceModeration: z.boolean().optional(),
  freeLaunchEndsAt: z.string().trim().max(30).optional(),
});
const couponCreateSchema = z.object({
  code: z.string().trim().min(3).max(32),
  discountType: z.enum(['percent', 'fixed']),
  discountValue: z.number().positive().max(1000000),
  currency: z.enum(['YER', 'SAR', 'USD']).optional().default('YER'),
  appliesTo: z.enum(['all', 'subscription', 'blue_badge', 'ad']).optional().default('all'),
  maxUses: z.number().int().min(1).max(100000).optional().default(100),
  expiresAt: z.string().trim().max(30).nullable().optional(),
});
const disputeDecisionSchema = z.object({
  status: z.enum(['resolved', 'closed']),
  resolutionNote: z.string().trim().max(400).optional().default(''),
  decisionAction: z
    .enum(['none', 'warning', 'commitment_penalty', 'badge_revoked', 'temp_suspend', 'perm_ban'])
    .optional()
    .default('none'),
  targetUserId: z.number().int().positive().nullable().optional(),
  penaltyPoints: z.number().int().min(0).max(50).optional().default(0),
  suspendDays: z.number().int().min(0).max(365).optional().default(0),
});
const createRoleSchema = z.object({
  code: z.string().trim().min(2).max(40).regex(/^[a-z0-9_]+$/),
  nameAr: z.string().trim().min(2).max(80),
  nameEn: z.string().trim().min(2).max(80),
  permissionCodes: z.array(z.string()).min(1),
});

router.get('/overview', (_req, res) => {
  const db = getDb();
  const policy = getPlatformPolicySnapshot(db);
  return res.json({
    success: true,
    data: {
      totalUsers: db.prepare('SELECT COUNT(*) AS c FROM users').get().c,
      totalProviders: db.prepare('SELECT COUNT(*) AS c FROM users WHERE is_provider = 1').get().c,
      pendingKyc: db.prepare("SELECT COUNT(*) AS c FROM users WHERE kyc_status = 'pending'").get().c,
      pendingBlueBadges: db.prepare("SELECT COUNT(*) AS c FROM blue_badge_requests WHERE status = 'pending'").get().c,
      categoriesCount: db.prepare('SELECT COUNT(*) AS c FROM categories WHERE is_active = 1').get().c,
      pendingCategoryProposals: db.prepare("SELECT COUNT(*) AS c FROM category_proposals WHERE status = 'pending'").get().c,
      servicesCount: db.prepare('SELECT COUNT(*) AS c FROM services WHERE is_active = 1').get().c,
      pendingServiceModeration: db.prepare("SELECT COUNT(*) AS c FROM services WHERE moderation_status = 'pending_review' AND is_active = 1").get().c,
      openRequestsCount: db.prepare("SELECT COUNT(*) AS c FROM service_requests WHERE status = 'open'").get().c,
      activeAdsCount: db.prepare("SELECT COUNT(*) AS c FROM ads WHERE status = 'active'").get().c,
      pendingSubscriptionsCount: db.prepare("SELECT COUNT(*) AS c FROM provider_subscriptions WHERE status = 'pending'").get().c,
      pendingPayments: db.prepare("SELECT COUNT(*) AS c FROM payment_transactions WHERE status = 'pending'").get().c,
      openDisputesCount: db.prepare("SELECT COUNT(*) AS c FROM disputes WHERE status = 'open'").get().c,
      openReportsCount: db.prepare("SELECT COUNT(*) AS c FROM reports WHERE status = 'open'").get().c,
      highSecurityEvents: db.prepare("SELECT COUNT(*) AS c FROM security_audit_logs WHERE severity IN ('HIGH','CRITICAL')").get().c,
      monetizationPhase: policy.monetizationPhase,
    },
  });
});

// Settings & 3-Phase Monetization Switcher
router.get('/settings', (_req, res) => {
  const db = getDb();
  return res.json({ success: true, data: getPlatformPolicySnapshot(db) });
});

router.put('/settings', requirePermission('settings.manage'), validateBody(settingsUpdateSchema), (req, res) => {
  const db = getDb();
  const s = req.validatedBody;
  const upsert = db.prepare(`
    INSERT INTO platform_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')
  `);
  const entries = [
    ['monetization_phase', s.monetizationPhase],
    ['blue_badge_fee_yer', s.blueBadgeFeeYer],
    ['blue_badge_fee_usd', s.blueBadgeFeeUsd],
    ['blue_badge_fee_sar', s.blueBadgeFeeSar],
    ['subscription_monthly_yer', s.subscriptionMonthlyYer],
    ['subscription_monthly_usd', s.subscriptionMonthlyUsd],
    ['require_service_moderation', s.requireServiceModeration],
    ['free_launch_ends_at', s.freeLaunchEndsAt],
  ];
  withTransaction(db, () => {
    for (const [key, val] of entries) {
      if (val !== undefined) upsert.run(key, String(val));
    }
  });

  logSecurityEvent({
    userId: req.user.id,
    eventType: 'ADMIN_POLICY_UPDATED',
    severity: 'WARN',
    req,
    details: `تحديث إعدادات المنصة / مرحلة التسعير -> ${s.monetizationPhase || 'settings_update'}`,
  });

  return res.json({ success: true, data: getPlatformPolicySnapshot(db), message: 'تم تحديث إعدادات المنصة بنجاح.' });
});

// Users & Onboarding KYC Review
router.get('/users', (_req, res) => {
  const db = getDb();
  const users = db.prepare(`
    SELECT id, full_name AS fullName, email, role, is_provider AS isProvider,
           kyc_status AS kycStatus, kyc_doc_type AS kycDocType, kyc_notes AS kycNotes,
           kyc_rejection_reason AS kycRejectionReason, is_verified AS isVerified,
           blue_badge_status AS blueBadgeStatus, commitment_score AS commitmentScore,
           completed_orders_count AS completedOrdersCount, suspension_until AS suspensionUntil,
           email_verified AS emailVerified, phone_verified AS phoneVerified,
           specialty, governorate, city, is_active AS isActive, mfa_enabled AS mfaEnabled, created_at AS createdAt
    FROM users ORDER BY id DESC
  `).all().map((u) => {
    const roles = db
      .prepare('SELECT r.code FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = ?')
      .all(u.id)
      .map((r) => r.code);
    return {
      ...u,
      roles,
      isProvider: Boolean(u.isProvider),
      isVerified: Boolean(u.isVerified),
      hasBlueBadge: u.blueBadgeStatus === 'active',
      emailVerified: Boolean(u.emailVerified),
      phoneVerified: Boolean(u.phoneVerified),
      isActive: Boolean(u.isActive),
      mfaEnabled: Boolean(u.mfaEnabled),
    };
  });
  return res.json({ success: true, data: users });
});

router.patch('/users/:id/status', requirePermission('users.manage'), validateBody(userStatusSchema), (req, res) => {
  const db = getDb();
  const targetId = Number(req.params.id);
  if (targetId === Number(req.user.id)) {
    return res.status(400).json({ success: false, error: 'لا يمكن تعطيل حساب المسؤول الحالي.' });
  }
  db.prepare('UPDATE users SET is_active = ?, suspension_until = CASE WHEN ? = 1 THEN NULL ELSE suspension_until END WHERE id = ?')
    .run(req.validatedBody.isActive ? 1 : 0, req.validatedBody.isActive ? 1 : 0, targetId);
  if (!req.validatedBody.isActive) {
    db.prepare("UPDATE refresh_tokens SET revoked_at = datetime('now') WHERE user_id = ? AND revoked_at IS NULL").run(targetId);
  }
  logSecurityEvent({
    userId: req.user.id,
    eventType: 'ADMIN_USER_STATUS_CHANGED',
    severity: 'WARN',
    req,
    details: `تحديث حالة الحساب #${targetId} -> active=${req.validatedBody.isActive}`,
  });
  return res.json({ success: true, message: 'تم تحديث حالة الحساب.' });
});

router.patch('/users/:id/kyc', requirePermission('kyc.review'), validateBody(kycDecisionSchema), (req, res) => {
  const db = getDb();
  const targetId = Number(req.params.id);
  const { kycStatus, isVerified, rejectionReason } = req.validatedBody;
  const verifiedInt = isVerified !== undefined ? (isVerified ? 1 : 0) : (kycStatus === 'approved' ? 1 : 0);

  db.prepare('UPDATE users SET kyc_status = ?, is_verified = ?, kyc_rejection_reason = ? WHERE id = ?')
    .run(kycStatus, verifiedInt, kycStatus === 'rejected' ? rejectionReason : '', targetId);

  createNotification({
    userId: targetId,
    title: 'تحديث حالة اعتماد مقدم الخدمة (Onboarding)',
    body: kycStatus === 'approved'
      ? 'تهانينا! تم قبول ملفك ووثائقك، ويمكنك الآن نشر خدماتك وتقديم عروض العمل على منصة درب.'
      : `تم رفض طلب الانضمام كمزود خدمة: ${rejectionReason || 'يرجى مراجعة المستندات والبيانات وإعادة الرفع.'}`,
    type: 'kyc_status',
  });

  logSecurityEvent({
    userId: req.user.id,
    eventType: 'ADMIN_KYC_DECISION',
    severity: 'INFO',
    req,
    details: `قرار مراجعة المزود #${targetId}: ${kycStatus}`,
  });
  return res.json({ success: true, message: 'تم تحديث قرار مراجعة المزود.' });
});

// Blue Badge Requests & Direct Grant/Revoke
router.get('/blue-badge-requests', requirePermission('badge.review'), (_req, res) => {
  const db = getDb();
  const rows = db.prepare(`
    SELECT br.id, br.user_id AS userId, br.payment_id AS paymentId, br.notes, br.status,
           br.decision_note AS decisionNote, br.created_at AS createdAt,
           u.full_name AS userName, u.email AS userEmail, u.specialty,
           u.commitment_score AS commitmentScore, u.completed_orders_count AS completedOrdersCount,
           pt.amount, pt.currency, pt.payment_ref AS paymentRef, pt.receipt_media_id AS receiptMediaId, pt.status AS paymentStatus
    FROM blue_badge_requests br
    JOIN users u ON u.id = br.user_id
    LEFT JOIN payment_transactions pt ON pt.id = br.payment_id
    ORDER BY br.id DESC
  `).all();
  return res.json({ success: true, data: rows });
});

router.patch('/blue-badge-requests/:id', requirePermission('badge.review'), validateBody(blueBadgeDecisionSchema), (req, res, next) => {
  try {
    const db = getDb();
    const id = Number(req.params.id);
    const { status, decisionNote } = req.validatedBody;
    const badgeReq = db.prepare('SELECT * FROM blue_badge_requests WHERE id = ?').get(id);
    if (!badgeReq) return res.status(404).json({ success: false, error: 'طلب الشارة الزرقاء غير موجود.' });

    const isApprove = status === 'approved' || status === 'active';
    const nextUserBadge = isApprove ? 'active' : (status === 'revoked' ? 'revoked' : 'none');

    if (badgeReq.payment_id) {
      const pay = db.prepare('SELECT status FROM payment_transactions WHERE id = ?').get(badgeReq.payment_id);
      if (pay && pay.status === 'pending') {
        decidePaymentUseCase({
          db,
          paymentId: badgeReq.payment_id,
          adminId: req.user.id,
          approved: isApprove,
          reviewNote: decisionNote,
        });
      }
    }

    withTransaction(db, () => {
      db.prepare('UPDATE blue_badge_requests SET status = ?, reviewed_by_id = ?, decision_note = ? WHERE id = ?')
        .run(isApprove ? 'approved' : 'rejected', req.user.id, decisionNote, id);
      db.prepare(`
        UPDATE users
        SET blue_badge_status = ?,
            blue_badge_expires_at = CASE WHEN ? = 'active' THEN datetime('now', '+365 days') ELSE NULL END
        WHERE id = ?
      `).run(nextUserBadge, nextUserBadge, badgeReq.user_id);
    });

    domainEventBus.publish('BLUE_BADGE_DECIDED', {
      userId: badgeReq.user_id,
      status: nextUserBadge,
      note: decisionNote,
    });

    return res.json({ success: true, message: 'تم تحديث قرار الشارة الزرقاء.' });
  } catch (err) {
    return next(err);
  }
});

// Catalog, Related Categories & Proposals
router.get('/categories', (_req, res) => {
  const db = getDb();
  const rows = db.prepare(`
    SELECT id, name_ar AS nameAr, name_en AS nameEn, description_ar AS descriptionAr,
           description_en AS descriptionEn, icon_name AS iconName,
           is_sensitive AS isSensitive, is_active AS isActive,
           supports_remote AS supportsRemote, supports_onsite AS supportsOnsite,
           requires_service_approval AS requiresServiceApproval
    FROM categories ORDER BY id ASC
  `).all().map((c) => {
    const relatedIds = db.prepare('SELECT related_category_id FROM category_relations WHERE category_id = ?')
      .all(c.id).map((r) => r.related_category_id);
    return {
      ...c,
      isSensitive: Boolean(c.isSensitive),
      isActive: Boolean(c.isActive),
      supportsRemote: Boolean(c.supportsRemote),
      supportsOnsite: Boolean(c.supportsOnsite),
      requiresServiceApproval: Boolean(c.requiresServiceApproval),
      relatedCategoryIds: relatedIds,
    };
  });
  return res.json({ success: true, data: rows });
});

router.post('/categories', requirePermission('catalog.manage'), validateBody(categorySchema), (req, res) => {
  const db = getDb();
  const {
    nameAr, nameEn, descriptionAr, descriptionEn, iconName,
    isSensitive, isActive, supportsRemote, supportsOnsite, requiresServiceApproval,
  } = req.validatedBody;
  const resInsert = db.prepare(`
    INSERT INTO categories (
      name_ar, name_en, description_ar, description_en, icon_name,
      is_sensitive, is_active, supports_remote, supports_onsite, requires_service_approval
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    nameAr, nameEn, descriptionAr, descriptionEn, iconName,
    isSensitive ? 1 : 0, isActive ? 1 : 0, supportsRemote ? 1 : 0, supportsOnsite ? 1 : 0, requiresServiceApproval ? 1 : 0
  );
  return res.status(201).json({ success: true, data: { id: resInsert.lastInsertRowid } });
});

router.put('/categories/:id', requirePermission('catalog.manage'), validateBody(categorySchema), (req, res) => {
  const db = getDb();
  const {
    nameAr, nameEn, descriptionAr, descriptionEn, iconName,
    isSensitive, isActive, supportsRemote, supportsOnsite, requiresServiceApproval,
  } = req.validatedBody;
  db.prepare(`
    UPDATE categories
    SET name_ar = ?, name_en = ?, description_ar = ?, description_en = ?, icon_name = ?,
        is_sensitive = ?, is_active = ?, supports_remote = ?, supports_onsite = ?, requires_service_approval = ?
    WHERE id = ?
  `).run(
    nameAr, nameEn, descriptionAr, descriptionEn, iconName,
    isSensitive ? 1 : 0, isActive ? 1 : 0, supportsRemote ? 1 : 0, supportsOnsite ? 1 : 0, requiresServiceApproval ? 1 : 0,
    Number(req.params.id)
  );
  return res.json({ success: true, message: 'تم تحديث القسم.' });
});

router.put('/categories/:id/relations', requirePermission('catalog.manage'), validateBody(categoryRelationsSchema), (req, res) => {
  const db = getDb();
  const catId = Number(req.params.id);
  const relatedIds = req.validatedBody.relatedCategoryIds.filter((rid) => rid !== catId);
  withTransaction(db, () => {
    db.prepare('DELETE FROM category_relations WHERE category_id = ? OR related_category_id = ?').run(catId, catId);
    const ins = db.prepare('INSERT OR IGNORE INTO category_relations (category_id, related_category_id) VALUES (?, ?)');
    for (const rid of relatedIds) {
      ins.run(catId, rid);
      ins.run(rid, catId);
    }
  });
  return res.json({ success: true, message: 'تم تحديث الأقسام ذات الصلة.' });
});

router.get('/category-proposals', requirePermission('catalog.manage'), (_req, res) => {
  const db = getDb();
  const rows = db.prepare(`
    SELECT cp.id, cp.name_ar AS nameAr, cp.name_en AS nameEn, cp.description, cp.status,
           cp.target_category_id AS targetCategoryId, cp.admin_note AS adminNote, cp.created_at AS createdAt,
           u.full_name AS proposedByName, u.email AS proposedByEmail
    FROM category_proposals cp
    JOIN users u ON u.id = cp.proposed_by_id
    ORDER BY cp.id DESC
  `).all();
  return res.json({ success: true, data: rows });
});

router.patch('/category-proposals/:id', requirePermission('catalog.manage'), validateBody(proposalDecisionSchema), (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const prop = db.prepare('SELECT * FROM category_proposals WHERE id = ?').get(id);
  if (!prop) return res.status(404).json({ success: false, error: 'المقترح غير موجود.' });

  const { status, targetCategoryId, nameAr, nameEn, adminNote } = req.validatedBody;
  let finalCatId = targetCategoryId || prop.target_category_id || null;

  withTransaction(db, () => {
    if (status === 'approved') {
      const catInsert = db.prepare(`
        INSERT INTO categories (name_ar, name_en, description_ar, icon_name, is_active)
        VALUES (?, ?, ?, 'category', 1)
      `).run(nameAr || prop.name_ar, nameEn || prop.name_en || prop.name_ar, prop.description || '');
      finalCatId = Number(catInsert.lastInsertRowid);
      db.prepare('INSERT OR IGNORE INTO provider_categories (user_id, category_id) VALUES (?, ?)')
        .run(prop.proposed_by_id, finalCatId);
    } else if (status === 'merged' && finalCatId) {
      db.prepare('INSERT OR IGNORE INTO provider_categories (user_id, category_id) VALUES (?, ?)')
        .run(prop.proposed_by_id, finalCatId);
    }

    db.prepare(`
      UPDATE category_proposals
      SET status = ?, target_category_id = ?, admin_note = ?, reviewed_by_id = ?
      WHERE id = ?
    `).run(status, finalCatId, adminNote, req.user.id, id);
  });

  domainEventBus.publish('PROPOSAL_DECIDED', {
    userId: prop.proposed_by_id,
    status,
    nameAr: nameAr || prop.name_ar,
    adminNote,
  });

  return res.json({ success: true, data: { id, status, targetCategoryId: finalCatId } });
});

// Service Moderation
router.get('/services', requirePermission('moderation.manage'), (req, res) => {
  const db = getDb();
  const filter = typeof req.query.moderationStatus === 'string' ? req.query.moderationStatus : '';
  const where = filter ? 'WHERE s.moderation_status = ?' : '';
  const sql = `
    SELECT s.id, s.title, s.price, s.currency, s.delivery_mode AS deliveryMode,
           s.moderation_status AS moderationStatus, s.is_featured AS isFeatured, s.is_active AS isActive,
           u.full_name AS providerName, c.name_ar AS categoryName, s.created_at AS createdAt
    FROM services s
    JOIN users u ON u.id = s.provider_id
    JOIN categories c ON c.id = s.category_id
    ${where}
    ORDER BY s.id DESC LIMIT 120
  `;
  const rows = (filter ? db.prepare(sql).all(filter) : db.prepare(sql).all())
    .map((r) => ({ ...r, isFeatured: Boolean(r.isFeatured), isActive: Boolean(r.isActive) }));
  return res.json({ success: true, data: rows });
});

router.patch('/services/:id/moderation', requirePermission('moderation.manage'), validateBody(serviceModerationSchema), (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM services WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ success: false, error: 'الخدمة غير موجودة.' });

  const { moderationStatus, isFeatured } = req.validatedBody;
  db.prepare(`
    UPDATE services
    SET moderation_status = ?,
        is_featured = COALESCE(?, is_featured),
        updated_at = datetime('now')
    WHERE id = ?
  `).run(moderationStatus, isFeatured !== undefined ? (isFeatured ? 1 : 0) : null, id);

  createNotification({
    userId: existing.provider_id,
    title: 'تحديث حالة مراجعة خدمتك',
    body: `أصبحت خدمتك "${existing.title}" بحالة: ${moderationStatus}`,
    type: 'service_moderation',
    referenceId: id,
  });

  return res.json({ success: true, message: 'تم تحديث حالة الخدمة.' });
});

// Finance, Plans, Subscriptions, Payments, Coupons & Referrals
router.get('/plans', (_req, res) => {
  const db = getDb();
  return res.json({
    success: true,
    data: db.prepare(`
      SELECT id, code, name_ar AS nameAr, name_en AS nameEn, price_monthly AS priceMonthly,
             price_yer AS priceYer, price_sar AS priceSar, billing_cycle AS billingCycle,
             max_offers_per_month AS maxOffersPerMonth, max_services AS maxServices,
             featured_priority AS featuredPriority, is_active AS isActive
      FROM subscription_plans ORDER BY price_monthly ASC
    `).all(),
  });
});

router.post('/plans', requirePermission('finance.manage'), validateBody(planSchema), (req, res) => {
  const db = getDb();
  const p = req.validatedBody;
  const resInsert = db.prepare(`
    INSERT INTO subscription_plans (
      code, name_ar, name_en, price_monthly, price_yer, price_sar, billing_cycle,
      max_offers_per_month, max_services, featured_priority, description_ar, description_en
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    p.code, p.nameAr, p.nameEn, p.priceMonthly, p.priceYer, p.priceSar, p.billingCycle,
    p.maxOffersPerMonth, p.maxServices, p.featuredPriority, p.descriptionAr, p.descriptionEn
  );
  return res.status(201).json({ success: true, data: { id: resInsert.lastInsertRowid } });
});

router.get('/subscriptions', requirePermission('finance.manage'), (_req, res) => {
  const db = getDb();
  const rows = db.prepare(`
    SELECT ps.id, ps.status, ps.payment_ref AS paymentRef, ps.starts_at AS startsAt, ps.expires_at AS expiresAt,
           u.full_name AS userName, u.email AS userEmail, sp.name_ar AS planName, sp.price_monthly AS priceMonthly
    FROM provider_subscriptions ps
    JOIN users u ON u.id = ps.user_id
    JOIN subscription_plans sp ON sp.id = ps.plan_id
    ORDER BY ps.id DESC
  `).all();
  return res.json({ success: true, data: rows });
});

router.patch('/subscriptions/:id', requirePermission('finance.manage'), validateBody(z.object({ status: z.enum(['active', 'cancelled', 'expired']) })), (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const sub = db.prepare('SELECT * FROM provider_subscriptions WHERE id = ?').get(id);
  if (!sub) return res.status(404).json({ success: false, error: 'الاشتراك غير موجود.' });

  if (req.validatedBody.status === 'active') {
    db.prepare("UPDATE provider_subscriptions SET status = 'cancelled' WHERE user_id = ? AND status = 'active' AND id != ?")
      .run(sub.user_id, id);
    db.prepare("UPDATE provider_subscriptions SET status = 'active', starts_at = datetime('now'), expires_at = datetime('now', '+30 days') WHERE id = ?")
      .run(id);
  } else {
    db.prepare('UPDATE provider_subscriptions SET status = ? WHERE id = ?').run(req.validatedBody.status, id);
  }

  createNotification({
    userId: sub.user_id,
    title: 'تحديث اشتراكك الشهري',
    body: req.validatedBody.status === 'active' ? 'تم تفعيل اشتراكك لمدة 30 يوماً.' : 'تم تحديث حالة اشتراكك.',
    type: 'subscription_status',
  });

  return res.json({ success: true, message: 'تم تحديث الاشتراك.' });
});

router.get('/payments', requirePermission('finance.manage'), (_req, res) => {
  const db = getDb();
  const rows = db.prepare(`
    SELECT pt.id, pt.user_id AS userId, pt.purpose, pt.target_id AS targetId, pt.amount, pt.currency,
           pt.discount_amount AS discountAmount, pt.payment_method AS paymentMethod, pt.payment_ref AS paymentRef,
           pt.receipt_media_id AS receiptMediaId, pt.status, pt.review_note AS reviewNote, pt.created_at AS createdAt,
           u.full_name AS userName, u.email AS userEmail, c.code AS couponCode
    FROM payment_transactions pt
    JOIN users u ON u.id = pt.user_id
    LEFT JOIN coupons c ON c.id = pt.coupon_id
    ORDER BY pt.id DESC LIMIT 120
  `).all();
  return res.json({ success: true, data: rows });
});

router.patch('/payments/:id', requirePermission('finance.manage'), validateBody(z.object({
  approved: z.boolean(),
  reviewNote: z.string().trim().max(300).optional().default(''),
})), (req, res, next) => {
  try {
    const db = getDb();
    const result = decidePaymentUseCase({
      db,
      paymentId: Number(req.params.id),
      adminId: req.user.id,
      approved: req.validatedBody.approved,
      reviewNote: req.validatedBody.reviewNote,
    });
    return res.json({ success: true, data: result, message: 'تمت معالجة المعاملة المالية بنجاح.' });
  } catch (err) {
    return next(err);
  }
});

router.get('/coupons', requirePermission('finance.manage'), (_req, res) => {
  const db = getDb();
  const rows = db.prepare(`
    SELECT id, code, discount_type AS discountType, discount_value AS discountValue, currency,
           applies_to AS appliesTo, max_uses AS maxUses, used_count AS usedCount,
           expires_at AS expiresAt, is_active AS isActive, created_at AS createdAt
    FROM coupons ORDER BY id DESC
  `).all().map((c) => ({ ...c, isActive: Boolean(c.isActive) }));
  return res.json({ success: true, data: rows });
});

router.post('/coupons', requirePermission('finance.manage'), validateBody(couponCreateSchema), (req, res) => {
  const db = getDb();
  const c = req.validatedBody;
  const resInsert = db.prepare(`
    INSERT INTO coupons (code, discount_type, discount_value, currency, applies_to, max_uses, expires_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(c.code.toUpperCase(), c.discountType, c.discountValue, c.currency, c.appliesTo, c.maxUses, c.expiresAt || null);
  return res.status(201).json({ success: true, data: { id: resInsert.lastInsertRowid } });
});

router.patch('/coupons/:id', requirePermission('finance.manage'), validateBody(z.object({ isActive: z.boolean() })), (req, res) => {
  const db = getDb();
  db.prepare('UPDATE coupons SET is_active = ? WHERE id = ?').run(req.validatedBody.isActive ? 1 : 0, Number(req.params.id));
  return res.json({ success: true, message: 'تم تحديث الكوبون.' });
});

router.get('/referrals', requirePermission('finance.manage'), (_req, res) => {
  const db = getDb();
  const rows = db.prepare(`
    SELECT r.id, r.referral_code AS referralCode, r.status, r.reward_type AS rewardType,
           r.reward_value AS rewardValue, r.created_at AS createdAt,
           ru.full_name AS referrerName, rf.full_name AS referredName
    FROM referrals r
    JOIN users ru ON ru.id = r.referrer_id
    JOIN users rf ON rf.id = r.referred_id
    ORDER BY r.id DESC LIMIT 120
  `).all();
  return res.json({ success: true, data: rows });
});

// Ads, Requests Overview
router.get('/ads', (_req, res) => {
  const db = getDb();
  const rows = db.prepare(`
    SELECT a.id, a.title_ar AS titleAr, a.title_en AS titleEn, a.subtitle_ar AS subtitleAr,
           a.target_city AS targetCity, a.badge_text AS badgeText, a.color_hex AS colorHex,
           a.status, u.full_name AS providerName, a.created_at AS createdAt
    FROM ads a
    LEFT JOIN users u ON u.id = a.provider_id
    ORDER BY a.id DESC
  `).all();
  return res.json({ success: true, data: rows });
});

router.post('/ads', requirePermission('moderation.manage'), validateBody(adCreateSchema), (req, res) => {
  const db = getDb();
  const a = req.validatedBody;
  const resInsert = db.prepare(`
    INSERT INTO ads (title_ar, title_en, subtitle_ar, subtitle_en, target_city, badge_text, color_hex, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(a.titleAr, a.titleEn, a.subtitleAr, a.subtitleEn, a.targetCity, a.badgeText, a.colorHex, a.status);
  return res.status(201).json({ success: true, data: { id: resInsert.lastInsertRowid } });
});

router.patch('/ads/:id', requirePermission('moderation.manage'), validateBody(z.object({ status: z.enum(['active', 'paused']) })), (req, res) => {
  const db = getDb();
  db.prepare('UPDATE ads SET status = ? WHERE id = ?').run(req.validatedBody.status, Number(req.params.id));
  return res.json({ success: true, message: 'تم تحديث حالة الإعلان.' });
});

router.get('/requests', (_req, res) => {
  const db = getDb();
  const rows = db.prepare(`
    SELECT sr.id, sr.title, sr.governorate, sr.city, sr.status, sr.pricing_type AS pricingType,
           sr.currency, sr.delivery_mode AS deliveryMode, sr.budget, sr.agreed_price AS agreedPrice,
           u.full_name AS requesterName, ap.full_name AS providerName, c.name_ar AS categoryName, sr.created_at AS createdAt
    FROM service_requests sr
    JOIN users u ON u.id = sr.requester_id
    JOIN categories c ON c.id = sr.category_id
    LEFT JOIN users ap ON ap.id = sr.assigned_provider_id
    ORDER BY sr.id DESC LIMIT 100
  `).all();
  return res.json({ success: true, data: rows });
});

// Disputes & Tiered Sanctions
router.get('/disputes', (_req, res) => {
  const db = getDb();
  const rows = db.prepare(`
    SELECT d.id, d.request_id AS requestId, d.reason, d.description, d.status,
           d.resolution_note AS resolutionNote, d.decision_action AS decisionAction,
           d.penalty_points AS penaltyPoints, d.created_at AS createdAt,
           u.full_name AS raisedByName, sr.title AS requestTitle,
           sr.assigned_provider_id AS providerId, ap.full_name AS providerName
    FROM disputes d
    JOIN users u ON u.id = d.raised_by_id
    JOIN service_requests sr ON sr.id = d.request_id
    LEFT JOIN users ap ON ap.id = sr.assigned_provider_id
    ORDER BY d.id DESC LIMIT 100
  `).all();
  return res.json({ success: true, data: rows });
});

router.patch('/disputes/:id', requirePermission('disputes.resolve'), validateBody(disputeDecisionSchema), (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const dispute = db.prepare(`
    SELECT d.*, sr.assigned_provider_id, sr.requester_id
    FROM disputes d
    JOIN service_requests sr ON sr.id = d.request_id
    WHERE d.id = ?
  `).get(id);
  if (!dispute) return res.status(404).json({ success: false, error: 'النزاع غير موجود.' });

  const { status, resolutionNote, decisionAction, targetUserId, penaltyPoints, suspendDays } = req.validatedBody;
  const sanctionTargetId = targetUserId || dispute.assigned_provider_id;

  withTransaction(db, () => {
    db.prepare(`
      UPDATE disputes
      SET status = ?, resolution_note = ?, decision_action = ?, penalty_points = ?, resolved_by_id = ?
      WHERE id = ?
    `).run(status, resolutionNote, decisionAction, penaltyPoints, req.user.id, id);

    if (sanctionTargetId && decisionAction !== 'none') {
      if (decisionAction === 'commitment_penalty' && penaltyPoints > 0) {
        db.prepare('UPDATE users SET commitment_score = MAX(0, commitment_score - ?) WHERE id = ?')
          .run(penaltyPoints, sanctionTargetId);
      } else if (decisionAction === 'badge_revoked') {
        db.prepare("UPDATE users SET blue_badge_status = 'revoked', commitment_score = MAX(0, commitment_score - 15) WHERE id = ?")
          .run(sanctionTargetId);
      } else if (decisionAction === 'temp_suspend') {
        const days = suspendDays > 0 ? suspendDays : 7;
        db.prepare(`UPDATE users SET suspension_until = datetime('now', '+' || ? || ' days') WHERE id = ?`)
          .run(String(days), sanctionTargetId);
      } else if (decisionAction === 'perm_ban') {
        db.prepare('UPDATE users SET is_active = 0 WHERE id = ?').run(sanctionTargetId);
        db.prepare("UPDATE refresh_tokens SET revoked_at = datetime('now') WHERE user_id = ? AND revoked_at IS NULL")
          .run(sanctionTargetId);
      }
    }
  });

  if (sanctionTargetId) {
    domainEventBus.publish('DISPUTE_RESOLVED', {
      userId: sanctionTargetId,
      requestId: dispute.request_id,
      action: decisionAction,
      note: resolutionNote,
    });
  }

  logSecurityEvent({
    userId: req.user.id,
    eventType: 'ADMIN_DISPUTE_RESOLVED',
    severity: decisionAction === 'perm_ban' ? 'HIGH' : 'WARN',
    req,
    details: `حسم النزاع #${id} -> action=${decisionAction} targetUser=${sanctionTargetId || 'none'}`,
  });

  return res.json({ success: true, message: 'تم تنفيذ قرار النزاع بنجاح.' });
});

router.get('/moderation-reports', (_req, res) => {
  const db = getDb();
  const rows = db.prepare(`
    SELECT r.id, r.target_type AS targetType, r.target_id AS targetId, r.reason, r.status,
           r.created_at AS createdAt, u.full_name AS reporterName
    FROM reports r
    JOIN users u ON u.id = r.reporter_id
    ORDER BY r.id DESC LIMIT 100
  `).all();
  return res.json({ success: true, data: rows });
});

router.patch('/moderation-reports/:id', requirePermission('disputes.resolve'), validateBody(z.object({ status: z.enum(['resolved', 'dismissed']) })), (req, res) => {
  const db = getDb();
  db.prepare('UPDATE reports SET status = ? WHERE id = ?').run(req.validatedBody.status, Number(req.params.id));
  return res.json({ success: true, message: 'تمت معالجة البلاغ.' });
});

// Dynamic RBAC Management
router.get('/permissions', (_req, res) => {
  const db = getDb();
  return res.json({
    success: true,
    data: db.prepare('SELECT id, code, description_ar AS descriptionAr, description_en AS descriptionEn FROM permissions ORDER BY id ASC').all(),
  });
});

router.get('/roles', (_req, res) => {
  const db = getDb();
  const roles = db.prepare('SELECT id, code, name_ar AS nameAr, name_en AS nameEn, is_system AS isSystem FROM roles ORDER BY id ASC').all()
    .map((r) => {
      const perms = db.prepare(`
        SELECT p.code FROM role_permissions rp
        JOIN permissions p ON p.id = rp.permission_id
        WHERE rp.role_id = ?
      `).all(r.id).map((p) => p.code);
      return { ...r, isSystem: Boolean(r.isSystem), permissions: perms };
    });
  return res.json({ success: true, data: roles });
});

router.post('/roles', requirePermission('roles.manage'), validateBody(createRoleSchema), (req, res) => {
  const db = getDb();
  const { code, nameAr, nameEn, permissionCodes } = req.validatedBody;
  let roleId;
  withTransaction(db, () => {
    const info = db.prepare('INSERT INTO roles (code, name_ar, name_en, is_system) VALUES (?, ?, ?, 0)').run(code, nameAr, nameEn);
    roleId = Number(info.lastInsertRowid);
    const link = db.prepare('INSERT OR IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)');
    for (const pCode of permissionCodes) {
      const perm = db.prepare('SELECT id FROM permissions WHERE code = ?').get(pCode);
      if (perm) link.run(roleId, perm.id);
    }
  });
  return res.status(201).json({ success: true, data: { id: roleId, code } });
});

router.put('/users/:id/roles', requirePermission('roles.manage'), validateBody(z.object({
  roleCodes: z.array(z.string()),
})), (req, res) => {
  const db = getDb();
  const targetId = Number(req.params.id);
  const { roleCodes } = req.validatedBody;
  withTransaction(db, () => {
    db.prepare('DELETE FROM user_roles WHERE user_id = ?').run(targetId);
    const link = db.prepare('INSERT OR IGNORE INTO user_roles (user_id, role_id) VALUES (?, ?)');
    for (const code of roleCodes) {
      const roleRow = db.prepare('SELECT id FROM roles WHERE code = ?').get(code);
      if (roleRow) link.run(targetId, roleRow.id);
    }
  });
  logSecurityEvent({
    userId: req.user.id,
    eventType: 'ADMIN_RBAC_ASSIGNED',
    severity: 'WARN',
    req,
    details: `تحديث أدوار المستخدم #${targetId} -> [${roleCodes.join(', ')}]`,
  });
  return res.json({ success: true, message: 'تم تحديث أدوار الموظف.' });
});

router.get('/security-logs', requirePermission('security.view'), (req, res) => {
  const db = getDb();
  const severity = typeof req.query.severity === 'string' ? req.query.severity.toUpperCase() : null;
  const allowed = ['INFO', 'WARN', 'HIGH', 'CRITICAL'];
  const sql = `
    SELECT l.id, l.user_id AS userId, u.email AS userEmail, l.event_type AS eventType,
           l.severity, l.ip_address AS ipAddress, l.endpoint, l.details, l.created_at AS createdAt
    FROM security_audit_logs l
    LEFT JOIN users u ON u.id = l.user_id
    ${severity && allowed.includes(severity) ? 'WHERE l.severity = ?' : ''}
    ORDER BY l.id DESC LIMIT 100
  `;
  const logs = severity && allowed.includes(severity) ? db.prepare(sql).all(severity) : db.prepare(sql).all();
  return res.json({ success: true, data: logs });
});

router.get('/backups', requirePermission('settings.manage'), (_req, res) => {
  const { listDatabaseBackups } = require('../db/backup');
  return res.json({ success: true, data: listDatabaseBackups() });
});

router.post('/backup', requirePermission('settings.manage'), (req, res) => {
  const { createDatabaseBackup } = require('../db/backup');
  const backup = createDatabaseBackup('admin');
  logSecurityEvent({
    userId: req.user.id,
    eventType: 'ADMIN_DB_BACKUP',
    severity: 'INFO',
    req,
    details: `إنشاء نسخة احتياطية لقاعدة البيانات: ${backup.fileName}`,
  });
  return res.status(201).json({ success: true, data: backup });
});

module.exports = router;

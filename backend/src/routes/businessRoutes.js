const express = require('express');
const { z } = require('zod');
const { getDb } = require('../db/database');
const { requireAuth } = require('../middleware/auth');
const { requireProvider } = require('../middleware/rbac');
const { validateBody } = require('../security/validation');
const { logSecurityEvent } = require('../security/auditLogger');

const router = express.Router();

const subscribeSchema = z.object({
  planId: z.number().int().positive(),
  paymentRef: z.string().trim().max(100).optional().default(''),
});

const adRequestSchema = z.object({
  titleAr: z.string().trim().min(4).max(100),
  titleEn: z.string().trim().min(4).max(100).optional().default('Sponsored Service'),
  subtitleAr: z.string().trim().max(150).optional().default(''),
  subtitleEn: z.string().trim().max(150).optional().default(''),
  targetCity: z.string().trim().max(50).optional().default('الكل'),
  linkServiceId: z.number().int().positive().nullable().optional(),
});

const reportSchema = z.object({
  targetType: z.enum(['service', 'request', 'user']),
  targetId: z.number().int().positive(),
  reason: z.string().trim().min(5).max(500),
});

// List Subscription Plans
router.get('/plans', (_req, res) => {
  const db = getDb();
  const plans = db.prepare(`
    SELECT id, code, name_ar AS nameAr, name_en AS nameEn, price_monthly AS priceMonthly,
           price_yer AS priceYer, price_sar AS priceSar, billing_cycle AS billingCycle,
           max_offers_per_month AS maxOffersPerMonth, max_services AS maxServices,
           featured_priority AS featuredPriority, description_ar AS descriptionAr, description_en AS descriptionEn
    FROM subscription_plans
    WHERE is_active = 1
    ORDER BY price_monthly ASC
  `).all();
  return res.json({ success: true, data: plans });
});

// Current Provider Subscription + Usage
router.get('/my-subscription', requireAuth, (req, res) => {
  const db = getDb();
  const active = db.prepare(`
    SELECT ps.id, ps.status, ps.payment_ref AS paymentRef, ps.starts_at AS startsAt, ps.expires_at AS expiresAt,
           sp.id AS planId, sp.code, sp.name_ar AS nameAr, sp.name_en AS nameEn, sp.price_monthly AS priceMonthly,
           sp.price_yer AS priceYer, sp.price_sar AS priceSar, sp.billing_cycle AS billingCycle,
           sp.max_offers_per_month AS maxOffersPerMonth, sp.max_services AS maxServices
    FROM provider_subscriptions ps
    JOIN subscription_plans sp ON sp.id = ps.plan_id
    WHERE ps.user_id = ?
    ORDER BY ps.id DESC LIMIT 1
  `).get(req.user.id);

  const servicesUsed = db.prepare('SELECT COUNT(*) AS count FROM services WHERE provider_id = ? AND is_active = 1')
    .get(req.user.id).count;
  const offersUsed = db.prepare("SELECT COUNT(*) AS count FROM request_offers WHERE provider_id = ? AND created_at >= datetime('now', '-30 days')")
    .get(req.user.id).count;

  return res.json({
    success: true,
    data: {
      subscription: active || null,
      usage: { servicesUsed, offersUsed },
    },
  });
});

// Provider subscribes or upgrades monthly plan
router.post('/subscribe', requireAuth, requireProvider, validateBody(subscribeSchema), (req, res) => {
  const db = getDb();
  const { planId, paymentRef } = req.validatedBody;
  const plan = db.prepare('SELECT * FROM subscription_plans WHERE id = ? AND is_active = 1').get(planId);
  if (!plan) {
    return res.status(404).json({ success: false, error: 'الباقة غير موجودة.' });
  }

  const isFree = Number(plan.price_monthly) === 0;
  const status = isFree ? 'active' : 'pending';

  if (isFree) {
    db.prepare("UPDATE provider_subscriptions SET status = 'cancelled' WHERE user_id = ? AND status = 'active'")
      .run(req.user.id);
  }

  const resInsert = db.prepare(`
    INSERT INTO provider_subscriptions (user_id, plan_id, status, payment_ref, starts_at, expires_at)
    VALUES (?, ?, ?, ?, CASE WHEN ? = 'active' THEN datetime('now') ELSE NULL END, CASE WHEN ? = 'active' THEN datetime('now', '+30 days') ELSE NULL END)
  `).run(req.user.id, planId, status, paymentRef || (isFree ? 'FREE' : 'PENDING-ADMIN'), status, status);

  return res.status(201).json({
    success: true,
    data: { id: resInsert.lastInsertRowid, status },
    message: isFree
      ? 'تم تفعيل الباقة المجانية.'
      : 'تم إرسال طلب الاشتراك الشهري وسيتم تفعيله بعد مراجعة الإدارة.',
  });
});

// Public Active Promoted Ads
router.get('/ads', (req, res) => {
  const db = getDb();
  const city = typeof req.query.city === 'string' ? req.query.city.trim() : '';

  const ads = db.prepare(`
    SELECT id, title_ar AS titleAr, title_en AS titleEn, subtitle_ar AS subtitleAr, subtitle_en AS subtitleEn,
           target_city AS targetCity, badge_text AS badgeText, color_hex AS colorHex, link_service_id AS linkServiceId
    FROM ads
    WHERE status = 'active' AND (? = '' OR target_city = 'الكل' OR target_city = ?)
    ORDER BY id DESC
  `).all(city, city);

  return res.json({ success: true, data: ads });
});

// Provider requests a sponsored ad banner
router.post('/ads', requireAuth, requireProvider, validateBody(adRequestSchema), (req, res) => {
  const db = getDb();
  const { titleAr, titleEn, subtitleAr, subtitleEn, targetCity, linkServiceId } = req.validatedBody;
  const resInsert = db.prepare(`
    INSERT INTO ads (provider_id, title_ar, title_en, subtitle_ar, subtitle_en, target_city, link_service_id, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')
  `).run(req.user.id, titleAr, titleEn, subtitleAr, subtitleEn, targetCity, linkServiceId ?? null);

  return res.status(201).json({
    success: true,
    data: { id: resInsert.lastInsertRowid, status: 'pending' },
    message: 'تم إرسال طلب الإعلان للمراجعة من الإدارة.',
  });
});

// User moderation report
router.post('/reports', requireAuth, validateBody(reportSchema), (req, res) => {
  const db = getDb();
  const { targetType, targetId, reason } = req.validatedBody;
  const resInsert = db.prepare(`
    INSERT INTO reports (reporter_id, target_type, target_id, reason)
    VALUES (?, ?, ?, ?)
  `).run(req.user.id, targetType, targetId, reason);

  logSecurityEvent({
    userId: req.user.id,
    eventType: 'CONTENT_REPORT_FILED',
    severity: 'WARN',
    req,
    details: `بلاغ على (${targetType} #${targetId}): ${reason}`,
  });

  return res.status(201).json({
    success: true,
    data: { id: resInsert.lastInsertRowid },
    message: 'تم استلام البلاغ بنجاح.',
  });
});

module.exports = router;

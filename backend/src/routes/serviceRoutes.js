const express = require('express');
const { z } = require('zod');
const { getDb } = require('../db/database');
const { requireAuth } = require('../middleware/auth');
const { requireProvider, assertOwnerOrAdmin } = require('../middleware/rbac');
const { validateBody } = require('../security/validation');

const { assertProviderCanAct, getPlatformPolicySnapshot } = require('../modules/monetization/domain/LifecyclePolicy');
const { domainEventBus } = require('../shared/kernel/DomainEventBus');

const router = express.Router();

const serviceSchema = z.object({
  categoryId: z.number().int().positive(),
  title: z.string().trim().min(4).max(120),
  description: z.string().trim().min(10).max(1500),
  pricingType: z.enum(['fixed', 'negotiable', 'inspection', 'scheduled']).optional().default('fixed'),
  currency: z.enum(['YER', 'SAR', 'USD']).optional().default('USD'),
  deliveryMode: z.enum(['remote', 'onsite', 'both']).optional().default('both'),
  price: z.number().min(0).max(10000000),
  durationLabel: z.string().trim().min(2).max(50).optional().default('حسب الاتفاق'),
  country: z.string().trim().max(50).optional().default('اليمن'),
  governorate: z.string().trim().max(60).optional().default(''),
  district: z.string().trim().max(60).optional().default(''),
  city: z.string().trim().max(50).optional().default(''),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
});

function haversineKm(lat1, lon1, lat2, lon2) {
  if (lat1 == null || lon1 == null || lat2 == null || lon2 == null) return null;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Number((R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(1));
}

router.get('/', (req, res) => {
  const db = getDb();
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const categoryId = req.query.categoryId ? Number(req.query.categoryId) : null;
  const providerId = req.query.providerId ? Number(req.query.providerId) : null;
  const governorate = typeof req.query.governorate === 'string' ? req.query.governorate.trim() : '';
  const city = typeof req.query.city === 'string' ? req.query.city.trim() : '';
  const pricingType = typeof req.query.pricingType === 'string' ? req.query.pricingType.trim() : '';
  const currency = typeof req.query.currency === 'string' ? req.query.currency.trim() : '';
  const deliveryMode = typeof req.query.deliveryMode === 'string' ? req.query.deliveryMode.trim() : '';
  const verifiedOnly = req.query.verifiedOnly === 'true';
  const userLat = req.query.lat ? Number(req.query.lat) : null;
  const userLng = req.query.lng ? Number(req.query.lng) : null;
  const maxDistanceKm = req.query.maxDistanceKm ? Number(req.query.maxDistanceKm) : null;

  const conditions = [
    's.is_active = 1',
    "s.moderation_status = 'approved'",
    'u.is_active = 1',
    "(u.suspension_until IS NULL OR datetime(u.suspension_until) <= datetime('now'))",
  ];
  const params = [];

  if (q) {
    conditions.push('(s.title LIKE ? OR s.description LIKE ? OR u.full_name LIKE ? OR c.name_ar LIKE ? OR c.name_en LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like, like);
  }
  if (categoryId && Number.isInteger(categoryId)) {
    conditions.push('s.category_id = ?');
    params.push(categoryId);
  }
  if (providerId && Number.isInteger(providerId)) {
    conditions.push('s.provider_id = ?');
    params.push(providerId);
  }
  if (governorate && governorate !== 'الكل' && governorate !== 'All') {
    conditions.push('s.governorate = ?');
    params.push(governorate);
  }
  if (city && city !== 'الكل' && city !== 'All') {
    conditions.push('s.city = ?');
    params.push(city);
  }
  if (['fixed', 'negotiable', 'inspection', 'scheduled'].includes(pricingType)) {
    conditions.push('s.pricing_type = ?');
    params.push(pricingType);
  }
  if (['YER', 'SAR', 'USD'].includes(currency)) {
    conditions.push('s.currency = ?');
    params.push(currency);
  }
  if (['remote', 'onsite'].includes(deliveryMode)) {
    conditions.push("(s.delivery_mode = 'both' OR s.delivery_mode = ?)");
    params.push(deliveryMode);
  }
  if (verifiedOnly) {
    conditions.push("u.blue_badge_status = 'active'");
  }

  let services = db.prepare(`
    SELECT s.id, s.provider_id AS providerId, s.category_id AS categoryId,
           s.title, s.description, s.pricing_type AS pricingType, s.currency, s.delivery_mode AS deliveryMode,
           s.moderation_status AS moderationStatus, s.price,
           s.duration_label AS durationLabel, s.country, s.governorate, s.district, s.city,
           s.latitude, s.longitude, s.is_featured AS isFeatured, s.created_at AS createdAt,
           u.full_name AS providerName, u.specialty AS providerSpecialty, u.is_verified AS providerVerified,
           u.blue_badge_status AS providerBlueBadgeStatus,
           u.commitment_score AS providerCommitmentScore,
           u.completed_orders_count AS providerCompletedOrders,
           c.name_ar AS categoryName, c.name_en AS categoryNameEn, c.is_sensitive AS categorySensitive,
           COALESCE(ROUND(AVG(r.rating), 1), 0) AS averageRating,
           COUNT(DISTINCT r.id) AS reviewCount
    FROM services s
    JOIN users u ON u.id = s.provider_id
    JOIN categories c ON c.id = s.category_id
    LEFT JOIN reviews r ON r.provider_id = u.id
    WHERE ${conditions.join(' AND ')}
    GROUP BY s.id
    ORDER BY s.is_featured DESC, (u.blue_badge_status = 'active') DESC, s.id DESC
  `).all(...params).map((row) => {
    const distanceKm = haversineKm(userLat, userLng, row.latitude, row.longitude);
    return {
      ...row,
      isFeatured: Boolean(row.isFeatured),
      providerVerified: Boolean(row.providerVerified),
      providerHasBlueBadge: row.providerBlueBadgeStatus === 'active',
      categorySensitive: Boolean(row.categorySensitive),
      distanceKm,
    };
  });

  if (maxDistanceKm && userLat != null && userLng != null) {
    services = services.filter((s) => s.distanceKm !== null && s.distanceKm <= maxDistanceKm);
  }

  if (req.query.sort === 'nearest' && userLat != null && userLng != null) {
    services.sort((a, b) => (a.distanceKm ?? 99999) - (b.distanceKm ?? 99999));
  } else if (req.query.sort === 'price_asc') {
    services.sort((a, b) => a.price - b.price);
  } else if (req.query.sort === 'top_rated') {
    services.sort((a, b) => b.averageRating - a.averageRating);
  }

  return res.json({ success: true, data: services });
});

router.get('/providers/:providerId', (req, res) => {
  const db = getDb();
  const providerId = Number(req.params.providerId);
  const provider = db.prepare(`
    SELECT id, full_name AS fullName, bio, specialty, country, governorate, district, city,
           latitude, longitude, is_verified AS isVerified, kyc_status AS kycStatus,
           blue_badge_status AS blueBadgeStatus, commitment_score AS commitmentScore,
           completed_orders_count AS completedOrdersCount, work_mode AS workMode,
           experience_years AS experienceYears, created_at AS createdAt
    FROM users
    WHERE id = ? AND is_provider = 1 AND is_active = 1
  `).get(providerId);

  if (!provider) {
    return res.status(404).json({ success: false, error: 'مقدم الخدمة غير موجود.' });
  }

  const departments = db.prepare(`
    SELECT c.id, c.name_ar AS nameAr, c.name_en AS nameEn
    FROM provider_categories pc
    JOIN categories c ON c.id = pc.category_id
    WHERE pc.user_id = ?
  `).all(providerId);

  const services = db.prepare(`
    SELECT s.id, s.title, s.description, s.pricing_type AS pricingType, s.currency,
           s.delivery_mode AS deliveryMode, s.price,
           s.duration_label AS durationLabel, s.governorate, s.city, c.name_ar AS categoryName
    FROM services s
    JOIN categories c ON c.id = s.category_id
    WHERE s.provider_id = ? AND s.is_active = 1 AND s.moderation_status = 'approved'
  `).all(providerId);

  const portfolio = db.prepare(`
    SELECT p.id, p.title, p.description, p.external_url AS externalUrl,
           p.media_file_id AS mediaFileId, p.completed_label AS completedLabel,
           p.category_id AS categoryId, c.name_ar AS categoryName, p.created_at AS createdAt
    FROM provider_portfolio_items p
    LEFT JOIN categories c ON c.id = p.category_id
    WHERE p.provider_id = ? AND p.is_approved = 1
    ORDER BY p.id DESC
  `).all(providerId);

  const reviews = db.prepare(`
    SELECT r.id, r.rating, r.comment, r.created_at AS createdAt, u.full_name AS reviewerName
    FROM reviews r
    JOIN users u ON u.id = r.reviewer_id
    WHERE r.provider_id = ?
    ORDER BY r.id DESC
  `).all(providerId);

  const ratingStats = db.prepare(`
    SELECT COALESCE(ROUND(AVG(rating), 1), 0) AS averageRating, COUNT(*) AS totalReviews
    FROM reviews WHERE provider_id = ?
  `).get(providerId);

  return res.json({
    success: true,
    data: {
      provider: {
        ...provider,
        isVerified: Boolean(provider.isVerified),
        hasBlueBadge: provider.blueBadgeStatus === 'active',
        ...ratingStats,
      },
      departments,
      services,
      portfolio,
      reviews,
    },
  });
});

// Provider creates a service (enforces mandatory onboarding/KYC, Lifecycle Phase 3 subscription & quota)
router.post('/', requireAuth, requireProvider, validateBody(serviceSchema), (req, res, next) => {
  try {
    const db = getDb();
    const {
      categoryId, title, description, pricingType, currency, deliveryMode, price, durationLabel,
      country, governorate, district, city, latitude, longitude,
    } = req.validatedBody;

    const cat = db.prepare('SELECT id, is_sensitive, requires_service_approval FROM categories WHERE id = ? AND is_active = 1').get(categoryId);
    if (!cat) {
      return res.status(404).json({ success: false, error: 'القسم غير موجود.' });
    }

    if (cat.is_sensitive === 1 && req.user.kyc_status !== 'approved' && req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        error: 'نشر الخدمات في الفئات الحساسة (الطبية/القانونية/الهندسية) يتطلب اعتماد توثيق الهوية (KYC) أولاً.',
      });
    }

    assertProviderCanAct(db, req.user, { action: 'create_service' });

    const sub = db.prepare(`
      SELECT sp.max_services AS maxServices, sp.featured_priority AS featuredPriority
      FROM provider_subscriptions ps
      JOIN subscription_plans sp ON sp.id = ps.plan_id
      WHERE ps.user_id = ? AND ps.status = 'active'
      ORDER BY ps.id DESC LIMIT 1
    `).get(req.user.id);
    const maxServices = sub ? sub.maxServices : 3;
    const currentCount = db.prepare('SELECT COUNT(*) AS count FROM services WHERE provider_id = ? AND is_active = 1').get(req.user.id).count;
    if (currentCount >= maxServices && req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        error: `وصلت للحد الأقصى من الخدمات (${maxServices}) في باقتك الحالية.`,
      });
    }

    const policy = getPlatformPolicySnapshot(db);
    const needsModeration =
      req.user.role !== 'admin' && (policy.requireServiceModeration || cat.requires_service_approval === 1);
    const initialModerationStatus = needsModeration ? 'pending_review' : 'approved';

    const isRemote = deliveryMode === 'remote';
    const effGov = isRemote ? 'عن بُعد' : governorate;
    const effDist = isRemote ? 'أونلاين' : district;
    const effCity = isRemote ? 'عن بُعد' : city;
    const effLat = isRemote ? null : (latitude ?? req.user.latitude ?? null);
    const effLng = isRemote ? null : (longitude ?? req.user.longitude ?? null);

    const resInsert = db.prepare(`
      INSERT INTO services (
        provider_id, category_id, title, description, pricing_type, currency, delivery_mode, moderation_status,
        price, duration_label, country, governorate, district, city, latitude, longitude, is_featured
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      req.user.id,
      categoryId,
      title,
      description,
      pricingType,
      currency,
      deliveryMode,
      initialModerationStatus,
      price,
      durationLabel,
      country,
      effGov,
      effDist,
      effCity,
      effLat,
      effLng,
      sub && sub.featuredPriority > 0 ? 1 : 0
    );

    db.prepare('INSERT OR IGNORE INTO provider_categories (user_id, category_id) VALUES (?, ?)').run(req.user.id, categoryId);

    const created = db.prepare('SELECT * FROM services WHERE id = ?').get(resInsert.lastInsertRowid);
    domainEventBus.publish('ServicePublished', {
      serviceId: created.id,
      providerId: req.user.id,
      categoryId,
      moderationStatus: initialModerationStatus,
    });
    return res.status(201).json({ success: true, data: created });
  } catch (err) {
    return next(err);
  }
});

router.put('/:id', requireAuth, requireProvider, validateBody(serviceSchema), (req, res, next) => {
  try {
    const db = getDb();
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM services WHERE id = ? AND is_active = 1').get(id);
    if (!existing) {
      return res.status(404).json({ success: false, error: 'الخدمة غير موجودة.' });
    }
    if (!assertOwnerOrAdmin(req, res, existing.provider_id, 'الخدمة')) return;

    const {
      categoryId, title, description, pricingType, currency, deliveryMode, price, durationLabel,
      country, governorate, district, city, latitude, longitude,
    } = req.validatedBody;

    const cat = db.prepare('SELECT id, is_sensitive, requires_service_approval FROM categories WHERE id = ? AND is_active = 1').get(categoryId);
    if (!cat) {
      return res.status(404).json({ success: false, error: 'القسم غير موجود.' });
    }
    if (cat.is_sensitive === 1 && req.user.kyc_status !== 'approved' && req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        error: 'النشر في الفئات الحساسة يتطلب اعتماد توثيق الهوية (KYC) أولاً.',
      });
    }

    assertProviderCanAct(db, req.user, { action: 'create_service' });

    const policy = getPlatformPolicySnapshot(db);
    const needsModeration =
      req.user.role !== 'admin' && (policy.requireServiceModeration || cat.requires_service_approval === 1);
    const nextModStatus = needsModeration ? 'pending_review' : existing.moderation_status;

    const isRemote = deliveryMode === 'remote';
    const effGov = isRemote ? 'عن بُعد' : governorate;
    const effDist = isRemote ? 'أونلاين' : district;
    const effCity = isRemote ? 'عن بُعد' : city;
    const effLat = isRemote ? null : (latitude ?? req.user.latitude ?? null);
    const effLng = isRemote ? null : (longitude ?? req.user.longitude ?? null);

    db.prepare(`
      UPDATE services
      SET category_id = ?, title = ?, description = ?, pricing_type = ?, currency = ?, delivery_mode = ?,
          moderation_status = ?, price = ?, duration_label = ?, country = ?, governorate = ?, district = ?,
          city = ?, latitude = ?, longitude = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(
      categoryId, title, description, pricingType, currency, deliveryMode,
      nextModStatus, price, durationLabel, country, effGov, effDist,
      effCity, effLat, effLng, id
    );

    const updated = db.prepare('SELECT * FROM services WHERE id = ?').get(id);
    return res.json({ success: true, data: updated });
  } catch (err) {
    return next(err);
  }
});

router.delete('/:id', requireAuth, requireProvider, (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM services WHERE id = ? AND is_active = 1').get(id);
  if (!existing) {
    return res.status(404).json({ success: false, error: 'الخدمة غير موجودة.' });
  }
  if (!assertOwnerOrAdmin(req, res, existing.provider_id, 'الخدمة')) return;

  db.prepare("UPDATE services SET is_active = 0, updated_at = datetime('now') WHERE id = ?").run(id);
  return res.json({ success: true, message: 'تم حذف الخدمة بنجاح.' });
});

module.exports = router;

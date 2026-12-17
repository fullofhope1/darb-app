const express = require('express');
const { z } = require('zod');
const { getDb } = require('../../../shared/infrastructure/db');
const { GeoPoint } = require('../../../shared/kernel/GeoPoint');
const { requireAuth } = require('../../../middleware/auth');
const { requireProvider } = require('../../../middleware/rbac');
const { validateBody } = require('../../../security/validation');

const router = express.Router();

const portfolioSchema = z.object({
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().min(5).max(1000),
  categoryId: z.number().int().positive().optional().nullable(),
  externalUrl: z.string().trim().max(250).optional().default(''),
  mediaFileId: z.number().int().positive().optional().nullable(),
  completedLabel: z.string().trim().max(40).optional().default(''),
});

const favoriteSchema = z.object({
  targetType: z.enum(['provider', 'service']),
  targetId: z.number().int().positive(),
});

// Path A: Browse & Search Provider Profiles (LinkedIn + Haraj + Khamsat Directory)
router.get('/providers', (req, res) => {
  const db = getDb();
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const categoryId = req.query.categoryId ? Number(req.query.categoryId) : null;
  const governorate = typeof req.query.governorate === 'string' ? req.query.governorate.trim() : '';
  const district = typeof req.query.district === 'string' ? req.query.district.trim() : '';
  const workMode = typeof req.query.workMode === 'string' ? req.query.workMode.trim() : '';
  const blueBadgeOnly = req.query.blueBadgeOnly === 'true';
  const sort = typeof req.query.sort === 'string' ? req.query.sort : '';
  const viewerGeo = GeoPoint.fromNullable(req.query.lat, req.query.lng);

  let sql = `
    SELECT u.id, u.full_name AS fullName, u.specialty, u.bio, u.governorate, u.district, u.city,
           u.latitude, u.longitude, u.work_mode AS workMode, u.experience_years AS experienceYears,
           u.blue_badge_status AS blueBadgeStatus, u.commitment_score AS commitmentScore,
           u.completed_orders_count AS completedOrdersCount, u.is_verified AS isVerified,
           COALESCE(AVG(r.rating), 0) AS averageRating,
           COUNT(DISTINCT r.id) AS totalReviews,
           COUNT(DISTINCT p.id) AS portfolioCount,
           COUNT(DISTINCT s.id) AS servicesCount
    FROM users u
    LEFT JOIN reviews r ON r.provider_id = u.id
    LEFT JOIN provider_portfolio_items p ON p.provider_id = u.id AND p.is_approved = 1
    LEFT JOIN services s ON s.provider_id = u.id AND s.is_active = 1 AND s.moderation_status = 'approved'
    WHERE u.is_provider = 1
      AND u.kyc_status = 'approved'
      AND u.is_active = 1
      AND (u.suspension_until IS NULL OR datetime(u.suspension_until) <= datetime('now'))
  `;
  const params = [];

  if (q) {
    sql += ' AND (u.full_name LIKE ? OR u.specialty LIKE ? OR u.bio LIKE ?)';
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  if (categoryId) {
    sql += ' AND EXISTS (SELECT 1 FROM provider_categories pc WHERE pc.user_id = u.id AND pc.category_id = ?)';
    params.push(categoryId);
  }
  if (governorate && governorate !== 'الكل') {
    sql += ' AND u.governorate = ?';
    params.push(governorate);
  }
  if (district && district !== 'الكل') {
    sql += ' AND u.district = ?';
    params.push(district);
  }
  if (workMode && ['remote', 'onsite'].includes(workMode)) {
    sql += " AND (u.work_mode = ? OR u.work_mode = 'both')";
    params.push(workMode);
  }
  if (blueBadgeOnly) {
    sql += " AND u.blue_badge_status = 'active'";
  }

  sql += ' GROUP BY u.id ORDER BY (u.blue_badge_status = \'active\') DESC, averageRating DESC, u.commitment_score DESC';

  let list = db.prepare(sql).all(...params).map((row) => {
    const providerGeo = GeoPoint.fromNullable(row.latitude, row.longitude);
    const cats = db
      .prepare(`
        SELECT c.id, c.name_ar AS nameAr, c.name_en AS nameEn
        FROM categories c
        JOIN provider_categories pc ON pc.category_id = c.id
        WHERE pc.user_id = ?
      `)
      .all(row.id);

    return {
      ...row,
      isVerified: Boolean(row.isVerified),
      hasBlueBadge: row.blueBadgeStatus === 'active',
      averageRating: Math.round(Number(row.averageRating || 0) * 10) / 10,
      distanceKm: viewerGeo ? viewerGeo.distanceKmTo(providerGeo) : null,
      departments: cats,
    };
  });

  if (sort === 'nearest' && viewerGeo) {
    list.sort((a, b) => (a.distanceKm ?? 99999) - (b.distanceKm ?? 99999));
  } else if (sort === 'commitment') {
    list.sort((a, b) => (b.commitmentScore ?? 0) - (a.commitmentScore ?? 0));
  }

  return res.json({ success: true, data: list });
});

// Rich Public Provider Profile (LinkedIn-style: Bio + Departments + Portfolio + Approved Services + Reviews; NO phone/email!)
router.get('/providers/:id/full', (req, res) => {
  const db = getDb();
  const providerId = Number(req.params.id);
  const provider = db
    .prepare(`
      SELECT id, full_name AS fullName, specialty, bio, governorate, district, city,
             work_mode AS workMode, experience_years AS experienceYears,
             blue_badge_status AS blueBadgeStatus, commitment_score AS commitmentScore,
             completed_orders_count AS completedOrdersCount, is_verified AS isVerified, kyc_status AS kycStatus,
             created_at AS createdAt
      FROM users
      WHERE id = ? AND is_provider = 1 AND is_active = 1
    `)
    .get(providerId);

  if (!provider) {
    return res.status(404).json({ success: false, error: 'ملف مقدم الخدمة غير موجود.' });
  }

  const departments = db
    .prepare(`
      SELECT c.id, c.name_ar AS nameAr, c.name_en AS nameEn
      FROM categories c
      JOIN provider_categories pc ON pc.category_id = c.id
      WHERE pc.user_id = ?
    `)
    .all(providerId);

  const portfolio = db
    .prepare(`
      SELECT p.id, p.title, p.description, p.external_url AS externalUrl, p.media_file_id AS mediaFileId,
             p.completed_label AS completedLabel, c.name_ar AS categoryName, c.name_en AS categoryNameEn,
             p.created_at AS createdAt
      FROM provider_portfolio_items p
      LEFT JOIN categories c ON c.id = p.category_id
      WHERE p.provider_id = ? AND p.is_approved = 1
      ORDER BY p.id DESC
    `)
    .all(providerId);

  const services = db
    .prepare(`
      SELECT s.id, s.title, s.description, s.pricing_type AS pricingType, s.currency, s.price,
             s.delivery_mode AS deliveryMode, s.duration_label AS durationLabel, s.city,
             c.name_ar AS categoryName, c.name_en AS categoryNameEn
      FROM services s
      JOIN categories c ON c.id = s.category_id
      WHERE s.provider_id = ? AND s.is_active = 1 AND s.moderation_status = 'approved'
      ORDER BY s.id DESC
    `)
    .all(providerId);

  const reviews = db
    .prepare(`
      SELECT r.id, r.rating, r.comment, r.created_at AS createdAt, u.full_name AS reviewerName
      FROM reviews r
      JOIN users u ON u.id = r.reviewer_id
      WHERE r.provider_id = ?
      ORDER BY r.id DESC
      LIMIT 30
    `)
    .all(providerId);

  const stats = db
    .prepare('SELECT COALESCE(AVG(rating), 0) AS avgRating, COUNT(*) AS totalReviews FROM reviews WHERE provider_id = ?')
    .get(providerId);

  return res.json({
    success: true,
    data: {
      provider: {
        ...provider,
        isVerified: Boolean(provider.isVerified),
        hasBlueBadge: provider.blueBadgeStatus === 'active',
        averageRating: Math.round(Number(stats.avgRating || 0) * 10) / 10,
        totalReviews: stats.totalReviews || 0,
      },
      departments,
      portfolio,
      services,
      reviews,
    },
  });
});

// Approved Provider manages their own Portfolio (أعمال سابقة)
router.post('/providers/portfolio', requireAuth, requireProvider, validateBody(portfolioSchema), (req, res) => {
  const db = getDb();
  if (req.user.kyc_status !== 'approved') {
    return res.status(403).json({
      success: false,
      error: 'يجب اعتماد طلب انضمامك كمقدم خدمة من الإدارة قبل نشر معرض الأعمال.',
    });
  }
  const { title, description, categoryId, externalUrl, mediaFileId, completedLabel } = req.validatedBody;
  const info = db
    .prepare(`
      INSERT INTO provider_portfolio_items (provider_id, category_id, title, description, external_url, media_file_id, completed_label)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `)
    .run(req.user.id, categoryId || null, title, description, externalUrl, mediaFileId || null, completedLabel);

  return res.status(201).json({
    success: true,
    data: { id: Number(info.lastInsertRowid), title },
  });
});

router.delete('/providers/portfolio/:itemId', requireAuth, requireProvider, (req, res) => {
  const db = getDb();
  const item = db
    .prepare('SELECT id, provider_id FROM provider_portfolio_items WHERE id = ?')
    .get(Number(req.params.itemId));
  if (!item) return res.status(404).json({ success: false, error: 'العمل غير موجود.' });
  if (Number(item.provider_id) !== Number(req.user.id) && req.user.role !== 'admin') {
    return res.status(403).json({ success: false, error: 'غير مصرح بحذف عمل لا يخصك.' });
  }
  db.prepare('DELETE FROM provider_portfolio_items WHERE id = ?').run(item.id);
  return res.json({ success: true, message: 'تم حذف العمل من المعرض.' });
});

// Saved / Bookmarked Providers & Services
router.get('/favorites', requireAuth, (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(`
      SELECT f.target_type AS targetType, f.target_id AS targetId, f.created_at AS createdAt,
             CASE WHEN f.target_type = 'provider' THEN u.full_name ELSE s.title END AS title,
             CASE WHEN f.target_type = 'provider' THEN u.specialty ELSE s.city END AS subtitle
      FROM favorites f
      LEFT JOIN users u ON f.target_type = 'provider' AND u.id = f.target_id
      LEFT JOIN services s ON f.target_type = 'service' AND s.id = f.target_id
      WHERE f.user_id = ?
      ORDER BY f.created_at DESC
    `)
    .all(req.user.id);
  return res.json({ success: true, data: rows });
});

router.post('/favorites', requireAuth, validateBody(favoriteSchema), (req, res) => {
  const db = getDb();
  const { targetType, targetId } = req.validatedBody;
  db.prepare('INSERT OR IGNORE INTO favorites (user_id, target_type, target_id) VALUES (?, ?, ?)').run(
    req.user.id,
    targetType,
    targetId
  );
  return res.status(201).json({ success: true, message: 'تمت الإضافة إلى المفضلة.' });
});

router.delete('/favorites/:targetType/:targetId', requireAuth, (req, res) => {
  const db = getDb();
  const targetType = String(req.params.targetType || '');
  const targetId = Number(req.params.targetId);
  if (!['provider', 'service'].includes(targetType) || !Number.isInteger(targetId)) {
    return res.status(400).json({ success: false, error: 'معرف المفضلة غير صالح.' });
  }
  db.prepare('DELETE FROM favorites WHERE user_id = ? AND target_type = ? AND target_id = ?').run(
    req.user.id,
    targetType,
    targetId
  );
  return res.json({ success: true, message: 'تمت الإزالة من المفضلة.' });
});

module.exports = router;

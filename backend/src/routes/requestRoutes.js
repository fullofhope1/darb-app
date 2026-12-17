const express = require('express');
const { z } = require('zod');
const { getDb } = require('../db/database');
const { withTransaction } = require('../shared/infrastructure/schemaV2');
const { encryptAtRest, decryptAtRest } = require('../security/crypto');
const { requireAuth } = require('../middleware/auth');
const { requireProvider } = require('../middleware/rbac');
const { validateBody } = require('../security/validation');
const { logSecurityEvent } = require('../security/auditLogger');
const { createNotification } = require('../services/notificationService');
const { GeoPoint } = require('../shared/kernel/GeoPoint');
const { assertProviderCanAct } = require('../modules/monetization/domain/LifecyclePolicy');
const { qualifyReferralIfAny } = require('../modules/monetization/application/MonetizationUseCases');
const { domainEventBus } = require('../shared/kernel/DomainEventBus');

const router = express.Router();

const createRequestSchema = z.object({
  categoryId: z.number().int().positive(),
  serviceId: z.number().int().positive().nullable().optional(),
  title: z.string().trim().min(3).max(140),
  details: z.string().trim().min(3).max(1500),
  address: z.string().trim().max(300).optional().default(''),
  country: z.string().trim().max(50).optional().default('اليمن'),
  governorate: z.string().trim().max(60).optional().default('صنعاء'),
  district: z.string().trim().max(60).optional().default('السبعين'),
  city: z.string().trim().max(50).optional().default('صنعاء'),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  preferredDate: z.string().trim().min(2).max(60),
  bookingSlot: z.string().trim().max(60).optional().default(''),
  pricingType: z.enum(['fixed', 'negotiable', 'inspection', 'scheduled']).optional().default('negotiable'),
  currency: z.enum(['YER', 'SAR', 'USD']).optional().default('USD'),
  deliveryMode: z.enum(['remote', 'onsite']).optional().default('onsite'),
  budget: z.number().min(0).max(10000000).optional().default(0),
}).superRefine((val, ctx) => {
  if ((val.deliveryMode || 'onsite') === 'onsite' && (!val.address || val.address.trim().length < 2)) {
    ctx.addIssue({
      code: 'custom',
      path: ['address'],
      message: 'يرجى إدخال الحي أو العنوان للطلبات الحضورية.',
    });
  }
});

const offerSchema = z.object({
  price: z.number().min(0).max(10000000),
  currency: z.enum(['YER', 'SAR', 'USD']).optional().default('USD'),
  durationLabel: z.string().trim().min(2).max(60),
  message: z.string().trim().min(8).max(1000),
});

const statusUpdateSchema = z.object({
  status: z.enum(['submitted', 'completed', 'cancelled']),
  deliveryNote: z.string().trim().max(600).optional().default(''),
  cancelReason: z.string().trim().max(300).optional().default(''),
});

const reopenSchema = z.object({
  reason: z.string().trim().min(4).max(300),
});

const disputeSchema = z.object({
  reason: z.string().trim().min(4).max(120),
  description: z.string().trim().min(10).max(1000),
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

function mapRequestRow(row, userLat = null, userLng = null, { hideExactLocation = false } = {}) {
  const distanceKm = haversineKm(userLat, userLng, row.latitude, row.longitude);
  const decryptedAddress = decryptAtRest(row.address_encrypted);
  return {
    id: row.id,
    requesterId: row.requester_id,
    requesterName: row.requester_name,
    categoryId: row.category_id,
    categoryName: row.category_name,
    categoryNameEn: row.category_name_en,
    serviceId: row.service_id,
    assignedProviderId: row.assigned_provider_id,
    assignedProviderName: row.assigned_provider_name || null,
    title: row.title,
    details: decryptAtRest(row.details_encrypted),
    address: hideExactLocation
      ? `${row.governorate} - ${row.city} (يظهر العنوان التفصيلي بعد القبول)`
      : decryptedAddress,
    country: row.country,
    governorate: row.governorate,
    district: row.district,
    city: row.city,
    latitude: hideExactLocation ? null : (row.latitude ?? null),
    longitude: hideExactLocation ? null : (row.longitude ?? null),
    distanceKm,
    preferredDate: row.preferred_date,
    bookingSlot: row.booking_slot || '',
    pricingType: row.pricing_type,
    currency: row.currency || 'USD',
    deliveryMode: row.delivery_mode || 'onsite',
    budget: Number(row.budget || 0),
    agreedPrice: Number(row.agreed_price || 0),
    agreedDuration: row.agreed_duration || '',
    deliveryNote: row.delivery_note || '',
    cancelReason: row.cancel_reason || '',
    status: row.status,
    offersCount: Number(row.offers_count || 0),
    hasReview: Boolean(row.review_id),
    createdAt: row.created_at,
  };
}

// Create Request & Broadcast cleanly according to deliveryMode (remote vs onsite) & related categories
router.post('/', requireAuth, validateBody(createRequestSchema), (req, res) => {
  const db = getDb();
  const {
    categoryId, serviceId, title, details, address,
    country, governorate, district, city, latitude, longitude,
    preferredDate, bookingSlot, pricingType, currency, deliveryMode, budget,
  } = req.validatedBody;

  const cat = db.prepare('SELECT id, name_ar FROM categories WHERE id = ? AND is_active = 1').get(categoryId);
  if (!cat) {
    return res.status(404).json({ success: false, error: 'القسم المطلوب غير موجود.' });
  }

  const isRemote = deliveryMode === 'remote';
  const effGov = isRemote ? 'عن بُعد' : governorate;
  const effDist = isRemote ? 'أونلاين' : district;
  const effCity = isRemote ? 'عن بُعد' : city;
  const effAddr = isRemote ? (address || 'عن بُعد (أونلاين)') : address;
  const reqLat = isRemote ? null : (latitude ?? req.user.latitude ?? null);
  const reqLng = isRemote ? null : (longitude ?? req.user.longitude ?? null);

  const resInsert = db.prepare(`
    INSERT INTO service_requests (
      requester_id, category_id, service_id, title, details_encrypted, address_encrypted,
      country, governorate, district, city, latitude, longitude, preferred_date, booking_slot,
      pricing_type, currency, delivery_mode, budget, status
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open')
  `).run(
    req.user.id,
    categoryId,
    serviceId ?? null,
    title,
    encryptAtRest(details),
    encryptAtRest(effAddr),
    country,
    effGov,
    effDist,
    effCity,
    reqLat,
    reqLng,
    preferredDate,
    bookingSlot,
    pricingType,
    currency,
    deliveryMode,
    budget
  );

  const requestId = resInsert.lastInsertRowid;

  let specialists = [];
  if (deliveryMode === 'remote') {
    specialists = db.prepare(`
      SELECT DISTINCT u.id
      FROM provider_categories pc
      JOIN users u ON u.id = pc.user_id
      WHERE pc.category_id = ?
        AND u.is_provider = 1
        AND u.is_active = 1
        AND u.kyc_status = 'approved'
        AND (u.suspension_until IS NULL OR datetime(u.suspension_until) <= datetime('now'))
        AND u.work_mode IN ('remote', 'both')
        AND u.id != ?
    `).all(categoryId, req.user.id);
  } else {
    const reqPoint = GeoPoint.fromNullable(reqLat, reqLng);
    const candidates = db.prepare(`
      SELECT DISTINCT u.id, u.governorate, u.latitude, u.longitude, u.service_radius_km AS serviceRadiusKm
      FROM provider_categories pc
      JOIN users u ON u.id = pc.user_id
      WHERE (pc.category_id = ? OR pc.category_id IN (SELECT related_category_id FROM category_relations WHERE category_id = ?))
        AND u.is_provider = 1
        AND u.is_active = 1
        AND u.kyc_status = 'approved'
        AND (u.suspension_until IS NULL OR datetime(u.suspension_until) <= datetime('now'))
        AND u.work_mode IN ('onsite', 'both')
        AND u.id != ?
    `).all(categoryId, categoryId, req.user.id);

    specialists = candidates.filter((c) => {
      if (c.governorate === governorate) return true;
      const pPoint = GeoPoint.fromNullable(c.latitude, c.longitude);
      if (reqPoint && pPoint) {
        return reqPoint.distanceKmTo(pPoint) <= (c.serviceRadiusKm || 25);
      }
      return false;
    });
  }

  for (const sp of specialists) {
    createNotification({
      userId: sp.id,
      title: `طلب ${deliveryMode === 'remote' ? 'عن بُعد' : 'حضوري'} جديد في (${cat.name_ar})`,
      body: `${title} • ${governorate} - ${city}`,
      type: 'department_request',
      referenceId: requestId,
    });
  }

  const createdRow = db.prepare(`
    SELECT sr.*, u.full_name AS requester_name, ap.full_name AS assigned_provider_name,
           c.name_ar AS category_name, c.name_en AS category_name_en,
           0 AS offers_count, NULL AS review_id
    FROM service_requests sr
    JOIN users u ON u.id = sr.requester_id
    JOIN categories c ON c.id = sr.category_id
    LEFT JOIN users ap ON ap.id = sr.assigned_provider_id
    WHERE sr.id = ?
  `).get(requestId);

  domainEventBus.publish('RequestCreated', {
    requestId: Number(requestId),
    requesterId: req.user.id,
    categoryId,
    deliveryMode,
  });

  return res.status(201).json({
    success: true,
    data: {
      ...mapRequestRow(createdRow),
      notifiedProvidersCount: specialists.length,
    },
  });
});

// My Requests
router.get('/my', requireAuth, (req, res) => {
  const db = getDb();
  const rows = db.prepare(`
    SELECT sr.*, u.full_name AS requester_name, ap.full_name AS assigned_provider_name,
           c.name_ar AS category_name, c.name_en AS category_name_en,
           (SELECT COUNT(*) FROM request_offers ro WHERE ro.request_id = sr.id) AS offers_count,
           r.id AS review_id
    FROM service_requests sr
    JOIN users u ON u.id = sr.requester_id
    JOIN categories c ON c.id = sr.category_id
    LEFT JOIN users ap ON ap.id = sr.assigned_provider_id
    LEFT JOIN reviews r ON r.request_id = sr.id
    WHERE sr.requester_id = ? OR sr.assigned_provider_id = ?
    ORDER BY sr.id DESC
  `).all(req.user.id, req.user.id);

  return res.json({
    success: true,
    data: rows.map((row) => mapRequestRow(row, req.user.latitude, req.user.longitude)),
  });
});

// Conversations List for the dedicated Messages Tab (#45)
router.get('/conversations', requireAuth, (req, res) => {
  const db = getDb();
  const rows = db.prepare(`
    SELECT sr.id AS requestId, sr.title, sr.status, sr.city,
           u.id AS requesterId, u.full_name AS requesterName,
           ap.id AS assignedProviderId, ap.full_name AS assignedProviderName,
           (SELECT COUNT(*) FROM messages m WHERE m.request_id = sr.id) AS messageCount,
           (SELECT MAX(m.created_at) FROM messages m WHERE m.request_id = sr.id) AS lastMessageAt
    FROM service_requests sr
    JOIN users u ON u.id = sr.requester_id
    LEFT JOIN users ap ON ap.id = sr.assigned_provider_id
    WHERE (sr.requester_id = ? OR sr.assigned_provider_id = ? OR EXISTS (
      SELECT 1 FROM request_offers ro WHERE ro.request_id = sr.id AND ro.provider_id = ?
    ))
    ORDER BY COALESCE(lastMessageAt, sr.updated_at) DESC
  `).all(req.user.id, req.user.id, req.user.id);

  return res.json({ success: true, data: rows });
});

// Specialist Department Feed (Browse allowed even in Phase 3 for approved providers; exact location masked)
router.get('/department-feed', requireAuth, requireProvider, (req, res, next) => {
  try {
    const db = getDb();
    assertProviderCanAct(db, req.user, { action: 'browse' });

    const governorate = typeof req.query.governorate === 'string' ? req.query.governorate.trim() : '';
    const city = typeof req.query.city === 'string' ? req.query.city.trim() : '';
    const deliveryMode = typeof req.query.deliveryMode === 'string' ? req.query.deliveryMode.trim() : '';
    const userLat = req.query.lat ? Number(req.query.lat) : req.user.latitude;
    const userLng = req.query.lng ? Number(req.query.lng) : req.user.longitude;

    const conditions = [
      "sr.status = 'open'",
      'sr.requester_id != ?',
      `(
        sr.category_id IN (SELECT category_id FROM provider_categories WHERE user_id = ?)
        OR sr.category_id IN (
          SELECT cr.category_id
          FROM category_relations cr
          JOIN provider_categories pc ON pc.category_id = cr.related_category_id
          WHERE pc.user_id = ? AND sr.delivery_mode = 'onsite'
        )
      )`,
    ];
    const params = [req.user.id, req.user.id, req.user.id];

    if (deliveryMode === 'remote' || deliveryMode === 'onsite') {
      conditions.push('sr.delivery_mode = ?');
      params.push(deliveryMode);
    }
    if (governorate && governorate !== 'الكل' && governorate !== 'All') {
      conditions.push("(sr.delivery_mode = 'remote' OR sr.governorate = ?)");
      params.push(governorate);
    }
    if (city && city !== 'الكل' && city !== 'All') {
      conditions.push("(sr.delivery_mode = 'remote' OR sr.city = ?)");
      params.push(city);
    }

    const rows = db.prepare(`
      SELECT sr.*, u.full_name AS requester_name, ap.full_name AS assigned_provider_name,
             c.name_ar AS category_name, c.name_en AS category_name_en,
             (SELECT COUNT(*) FROM request_offers ro WHERE ro.request_id = sr.id) AS offers_count,
             NULL AS review_id
      FROM service_requests sr
      JOIN users u ON u.id = sr.requester_id
      JOIN categories c ON c.id = sr.category_id
      LEFT JOIN users ap ON ap.id = sr.assigned_provider_id
      WHERE ${conditions.join(' AND ')}
      ORDER BY sr.id DESC
    `).all(...params);

    const mapped = rows.map((row) => mapRequestRow(row, userLat, userLng, { hideExactLocation: true }));
    if (req.query.sort === 'nearest' && userLat != null && userLng != null) {
      mapped.sort((a, b) => (a.distanceKm ?? 99999) - (b.distanceKm ?? 99999));
    }

    return res.json({ success: true, data: mapped });
  } catch (err) {
    return next(err);
  }
});

// My Disputes
router.get('/disputes/my', requireAuth, (req, res) => {
  const db = getDb();
  const rows = db.prepare(`
    SELECT d.id, d.request_id AS requestId, d.reason, d.description, d.status,
           d.resolution_note AS resolutionNote, d.decision_action AS decisionAction,
           d.penalty_points AS penaltyPoints, d.created_at AS createdAt,
           sr.title AS requestTitle
    FROM disputes d
    JOIN service_requests sr ON sr.id = d.request_id
    WHERE d.raised_by_id = ? OR sr.requester_id = ? OR sr.assigned_provider_id = ?
    ORDER BY d.id DESC
  `).all(req.user.id, req.user.id, req.user.id);
  return res.json({ success: true, data: rows });
});

// Request Details + Offers
router.get('/:id', requireAuth, (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const row = db.prepare(`
    SELECT sr.*, u.full_name AS requester_name, ap.full_name AS assigned_provider_name,
           c.name_ar AS category_name, c.name_en AS category_name_en,
           (SELECT COUNT(*) FROM request_offers ro WHERE ro.request_id = sr.id) AS offers_count,
           r.id AS review_id
    FROM service_requests sr
    JOIN users u ON u.id = sr.requester_id
    JOIN categories c ON c.id = sr.category_id
    LEFT JOIN users ap ON ap.id = sr.assigned_provider_id
    LEFT JOIN reviews r ON r.request_id = sr.id
    WHERE sr.id = ?
  `).get(id);

  if (!row) {
    return res.status(404).json({ success: false, error: 'الطلب غير موجود.' });
  }

  const isDepartmentSpecialist =
    req.user.is_provider === 1 &&
    row.status === 'open' &&
    Boolean(
      db.prepare(`
        SELECT 1 FROM provider_categories pc
        WHERE pc.user_id = ?
          AND (pc.category_id = ? OR (
            ? = 'onsite' AND pc.category_id IN (SELECT related_category_id FROM category_relations WHERE category_id = ?)
          ))
        LIMIT 1
      `).get(req.user.id, row.category_id, row.delivery_mode || 'onsite', row.category_id)
    );

  const isAuthorizedParticipant =
    req.user.role === 'admin' ||
    Number(row.requester_id) === Number(req.user.id) ||
    Number(row.assigned_provider_id) === Number(req.user.id);

  if (!isAuthorizedParticipant && !isDepartmentSpecialist) {
    logSecurityEvent({
      userId: req.user.id,
      eventType: 'IDOR_BOLA_ATTEMPT',
      severity: 'HIGH',
      req,
      details: `محاولة وصول غير مصرح به للطلب #${id}.`,
    });
    return res.status(403).json({ success: false, error: 'غير مصرح لك بعرض هذا الطلب.' });
  }

  let offers;
  if (req.user.role === 'admin' || Number(row.requester_id) === Number(req.user.id)) {
    offers = db.prepare(`
      SELECT ro.id, ro.request_id AS requestId, ro.provider_id AS providerId,
             ro.price, ro.currency, ro.duration_label AS durationLabel, ro.message, ro.status, ro.created_at AS createdAt,
             u.full_name AS providerName, u.specialty AS providerSpecialty, u.city AS providerCity,
             u.is_verified AS providerVerified, u.blue_badge_status AS providerBlueBadgeStatus,
             u.commitment_score AS providerCommitmentScore,
             COALESCE((SELECT ROUND(AVG(rv.rating), 1) FROM reviews rv WHERE rv.provider_id = u.id), 0) AS providerRating
      FROM request_offers ro
      JOIN users u ON u.id = ro.provider_id
      WHERE ro.request_id = ?
      ORDER BY (u.blue_badge_status = 'active') DESC, ro.id DESC
    `).all(id).map((o) => ({
      ...o,
      providerVerified: Boolean(o.providerVerified),
      providerHasBlueBadge: o.providerBlueBadgeStatus === 'active',
    }));
  } else {
    offers = db.prepare(`
      SELECT ro.id, ro.request_id AS requestId, ro.provider_id AS providerId,
             ro.price, ro.currency, ro.duration_label AS durationLabel, ro.message, ro.status, ro.created_at AS createdAt,
             u.full_name AS providerName, u.specialty AS providerSpecialty, u.city AS providerCity,
             u.is_verified AS providerVerified, u.blue_badge_status AS providerBlueBadgeStatus,
             u.commitment_score AS providerCommitmentScore, 0 AS providerRating
      FROM request_offers ro
      JOIN users u ON u.id = ro.provider_id
      WHERE ro.request_id = ? AND ro.provider_id = ?
    `).all(id, req.user.id).map((o) => ({
      ...o,
      providerVerified: Boolean(o.providerVerified),
      providerHasBlueBadge: o.providerBlueBadgeStatus === 'active',
    }));
  }

  return res.json({
    success: true,
    data: {
      ...mapRequestRow(row, req.user.latitude, req.user.longitude, {
        hideExactLocation: !isAuthorizedParticipant,
      }),
      offers,
    },
  });
});

// Specialist applies to a request (enforces mandatory Onboarding/KYC + Phase 3 subscription + blocks)
router.post('/:id/offers', requireAuth, requireProvider, validateBody(offerSchema), (req, res, next) => {
  try {
    const db = getDb();
    const requestId = Number(req.params.id);
    const request = db.prepare(`
      SELECT sr.*, c.is_sensitive
      FROM service_requests sr
      JOIN categories c ON c.id = sr.category_id
      WHERE sr.id = ?
    `).get(requestId);

    if (!request) {
      return res.status(404).json({ success: false, error: 'الطلب غير موجود.' });
    }
    if (request.status !== 'open') {
      return res.status(400).json({ success: false, error: 'هذا الطلب لم يعد مفتوحاً لتلقي العروض.' });
    }
    if (Number(request.requester_id) === Number(req.user.id)) {
      return res.status(400).json({ success: false, error: 'لا يمكنك التقديم على طلبك الشخصي.' });
    }

    const blocked = db.prepare(
      'SELECT 1 FROM user_blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)'
    ).get(request.requester_id, req.user.id, req.user.id, request.requester_id);
    if (blocked) {
      return res.status(403).json({ success: false, error: 'تعذر إرسال العرض بسبب حظر التواصل مع صاحب الطلب.' });
    }

    if (request.is_sensitive === 1 && req.user.kyc_status !== 'approved' && req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        error: 'التقديم على طلبات الفئات الحساسة يتطلب اعتماد توثيق الهوية (KYC) أولاً.',
      });
    }

    assertProviderCanAct(db, req.user, { action: 'submit_offer' });

    const existing = db.prepare('SELECT id FROM request_offers WHERE request_id = ? AND provider_id = ?')
      .get(requestId, req.user.id);
    if (existing) {
      return res.status(409).json({ success: false, error: 'لقد قدّمت عرضك على هذا الطلب مسبقاً.' });
    }

    const sub = db.prepare(`
      SELECT sp.max_offers_per_month AS maxOffers
      FROM provider_subscriptions ps
      JOIN subscription_plans sp ON sp.id = ps.plan_id
      WHERE ps.user_id = ? AND ps.status = 'active'
      ORDER BY ps.id DESC LIMIT 1
    `).get(req.user.id);
    const maxOffers = sub ? sub.maxOffers : 25;
    const offersThisMonth = db.prepare(`
      SELECT COUNT(*) AS count FROM request_offers
      WHERE provider_id = ? AND created_at >= datetime('now', '-30 days')
    `).get(req.user.id).count;

    if (offersThisMonth >= maxOffers && req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        error: `استنفدت حد العروض الشهري (${maxOffers}) لباقتك.`,
      });
    }

    const { price, currency, durationLabel, message } = req.validatedBody;
    const resInsert = db.prepare(`
      INSERT INTO request_offers (request_id, provider_id, price, currency, duration_label, message)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(requestId, req.user.id, price, currency, durationLabel, message);

    createNotification({
      userId: request.requester_id,
      title: 'عرض جديد على طلبك',
      body: `تقدّم ${req.user.full_name} بعرض (${price} ${currency} • ${durationLabel}) على: ${request.title}`,
      type: 'offer_received',
      referenceId: requestId,
    });

    const created = db.prepare('SELECT * FROM request_offers WHERE id = ?').get(resInsert.lastInsertRowid);
    return res.status(201).json({ success: true, data: created });
  } catch (err) {
    return next(err);
  }
});

router.post('/:id/offers/:offerId/accept', requireAuth, (req, res, next) => {
  try {
    const db = getDb();
    const requestId = Number(req.params.id);
    const offerId = Number(req.params.offerId);

    const request = db.prepare('SELECT * FROM service_requests WHERE id = ?').get(requestId);
    if (!request) {
      return res.status(404).json({ success: false, error: 'الطلب غير موجود.' });
    }
    if (Number(request.requester_id) !== Number(req.user.id)) {
      logSecurityEvent({
        userId: req.user.id,
        eventType: 'IDOR_BOLA_ATTEMPT',
        severity: 'HIGH',
        req,
        details: `محاولة قبول عرض لطلب لا يملكه المستخدم (RequestID=${requestId}).`,
      });
      return res.status(403).json({ success: false, error: 'غير مصرح لك باختيار مزود لهذا الطلب.' });
    }
    if (request.status !== 'open') {
      return res.status(400).json({ success: false, error: 'تم إسناد هذا الطلب مسبقاً.' });
    }

    const offer = db.prepare('SELECT * FROM request_offers WHERE id = ? AND request_id = ?').get(offerId, requestId);
    if (!offer) {
      return res.status(404).json({ success: false, error: 'العرض غير موجود.' });
    }

    withTransaction(db, () => {
      db.prepare(`
        UPDATE service_requests
        SET assigned_provider_id = ?, agreed_price = ?, agreed_duration = ?, currency = ?,
            status = 'in_progress', updated_at = datetime('now')
        WHERE id = ?
      `).run(offer.provider_id, offer.price, offer.duration_label, offer.currency || request.currency || 'USD', requestId);

      db.prepare("UPDATE request_offers SET status = 'accepted' WHERE id = ?").run(offerId);
      db.prepare("UPDATE request_offers SET status = 'rejected' WHERE request_id = ? AND id != ?").run(requestId, offerId);

      db.prepare(`
        INSERT OR IGNORE INTO conversations (context_type, request_id, service_id, client_id, provider_id, is_agreed)
        VALUES ('request', ?, ?, ?, ?, 1)
      `).run(requestId, request.service_id || null, request.requester_id, offer.provider_id);
    });

    createNotification({
      userId: offer.provider_id,
      title: 'تم اختيارك لتنفيذ الطلب!',
      body: `تم قبول عرضك على طلب: ${request.title}.`,
      type: 'offer_accepted',
      referenceId: requestId,
    });

    domainEventBus.publish('OfferAccepted', {
      requestId,
      offerId,
      requesterId: req.user.id,
      providerId: offer.provider_id,
      title: request.title,
    });

    return res.json({ success: true, message: 'تم قبول العرض وبدء التنفيذ.' });
  } catch (err) {
    return next(err);
  }
});

// Reopen a request when assigned provider no-shows or misses agreement (#Q8 SLA protection)
router.post('/:id/reopen', requireAuth, validateBody(reopenSchema), (req, res, next) => {
  try {
    const db = getDb();
    const requestId = Number(req.params.id);
    const { reason } = req.validatedBody;
    const request = db.prepare('SELECT * FROM service_requests WHERE id = ?').get(requestId);
    if (!request) {
      return res.status(404).json({ success: false, error: 'الطلب غير موجود.' });
    }
    if (Number(request.requester_id) !== Number(req.user.id)) {
      return res.status(403).json({ success: false, error: 'فقط صاحب الطلب يمكنه إعادة فتح الطلب.' });
    }
    if (!['accepted', 'in_progress'].includes(request.status)) {
      return res.status(400).json({ success: false, error: 'يمكن إعادة فتح الطلبات قيد التنفيذ أو المقبولة فقط.' });
    }

    const oldProviderId = request.assigned_provider_id;
    withTransaction(db, () => {
      db.prepare(`
        UPDATE service_requests
        SET status = 'open', assigned_provider_id = NULL, agreed_price = 0, agreed_duration = '',
            cancel_reason = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(reason, requestId);

      if (oldProviderId) {
        db.prepare("UPDATE request_offers SET status = 'rejected' WHERE request_id = ? AND provider_id = ?")
          .run(requestId, oldProviderId);
        db.prepare('UPDATE users SET commitment_score = MAX(0, commitment_score - 10) WHERE id = ?')
          .run(oldProviderId);
      }
    });

    if (oldProviderId) {
      createNotification({
        userId: oldProviderId,
        title: 'تم إلغاء الإسناد وإعادة فتح الطلب',
        body: `أعاد العميل فتح الطلب "${request.title}" بسبب: ${reason} (تم خصم 10 نقاط التزام).`,
        type: 'request_reopened',
        referenceId: requestId,
      });
    }

    logSecurityEvent({
      userId: req.user.id,
      eventType: 'REQUEST_REOPENED_SLA',
      severity: 'WARN',
      req,
      details: `إعادة فتح الطلب #${requestId} - السبب: ${reason}`,
    });

    return res.json({ success: true, message: 'تم إعادة فتح الطلب لاستقبال عروض جديدة.' });
  } catch (err) {
    return next(err);
  }
});

// Provider Submission (#43) -> Customer Approval (#44) -> Completed or Cancelled
router.patch('/:id/status', requireAuth, validateBody(statusUpdateSchema), (req, res, next) => {
  try {
    const db = getDb();
    const id = Number(req.params.id);
    const { status: nextStatus, deliveryNote, cancelReason } = req.validatedBody;

    const request = db.prepare('SELECT * FROM service_requests WHERE id = ?').get(id);
    if (!request) {
      return res.status(404).json({ success: false, error: 'الطلب غير موجود.' });
    }

    const isRequester = Number(request.requester_id) === Number(req.user.id);
    const isProvider = Number(request.assigned_provider_id) === Number(req.user.id);

    if (!isRequester && !isProvider && req.user.role !== 'admin') {
      logSecurityEvent({
        userId: req.user.id,
        eventType: 'IDOR_BOLA_ATTEMPT',
        severity: 'HIGH',
        req,
        details: `محاولة تعديل حالة الطلب #${id} من طرف غير مشارك.`,
      });
      return res.status(403).json({ success: false, error: 'غير مصرح لك بتعديل هذا الطلب.' });
    }

    if (nextStatus === 'cancelled') {
      if (!isRequester || request.status !== 'open') {
        return res.status(403).json({ success: false, error: 'يمكن لصاحب الطلب إلغاء الطلب المفتوح فقط.' });
      }
    } else if (nextStatus === 'submitted') {
      if (!isProvider || request.status !== 'in_progress') {
        return res.status(403).json({ success: false, error: 'يمكن لمقدم الخدمة تسليم العمل قيد التنفيذ فقط.' });
      }
    } else if (nextStatus === 'completed') {
      if (!['in_progress', 'submitted'].includes(request.status)) {
        return res.status(400).json({ success: false, error: 'لا يمكن إكمال هذا الطلب في حالته الحالية.' });
      }
    }

    withTransaction(db, () => {
      db.prepare(`
        UPDATE service_requests
        SET status = ?,
            delivery_note = CASE WHEN ? != '' THEN ? ELSE delivery_note END,
            cancel_reason = CASE WHEN ? != '' THEN ? ELSE cancel_reason END,
            cancelled_by_id = CASE WHEN ? = 'cancelled' THEN ? ELSE cancelled_by_id END,
            updated_at = datetime('now')
        WHERE id = ?
      `).run(nextStatus, deliveryNote, deliveryNote, cancelReason, cancelReason, nextStatus, req.user.id, id);

      if (nextStatus === 'completed' && request.assigned_provider_id) {
        db.prepare('UPDATE users SET completed_orders_count = completed_orders_count + 1 WHERE id = ?')
          .run(request.assigned_provider_id);
        qualifyReferralIfAny(db, request.assigned_provider_id);
        qualifyReferralIfAny(db, request.requester_id);
      }
    });

    const notifyTarget = isRequester ? request.assigned_provider_id : request.requester_id;
    if (notifyTarget) {
      const label = nextStatus === 'submitted' ? 'تم تسليم العمل للمعاينة' : (nextStatus === 'completed' ? 'مكتمل' : 'ملغي');
      createNotification({
        userId: notifyTarget,
        title: 'تحديث حالة الطلب',
        body: `أصبح الطلب "${request.title}" بحالة: ${label}`,
        type: 'request_status',
        referenceId: id,
      });
    }

    return res.json({ success: true, data: { id, status: nextStatus } });
  } catch (err) {
    return next(err);
  }
});

// Raise Dispute (#88)
router.post('/:id/disputes', requireAuth, validateBody(disputeSchema), (req, res) => {
  const db = getDb();
  const requestId = Number(req.params.id);
  const request = db.prepare('SELECT * FROM service_requests WHERE id = ?').get(requestId);
  if (!request) {
    return res.status(404).json({ success: false, error: 'الطلب غير موجود.' });
  }

  const isParticipant =
    Number(request.requester_id) === Number(req.user.id) ||
    Number(request.assigned_provider_id) === Number(req.user.id);
  if (!isParticipant) {
    return res.status(403).json({ success: false, error: 'غير مصرح لك برفع نزاع على هذا الطلب.' });
  }

  const { reason, description } = req.validatedBody;
  const resInsert = db.prepare(`
    INSERT INTO disputes (request_id, raised_by_id, reason, description)
    VALUES (?, ?, ?, ?)
  `).run(requestId, req.user.id, reason, description);

  if (['accepted', 'in_progress', 'submitted'].includes(request.status)) {
    db.prepare("UPDATE service_requests SET status = 'disputed', updated_at = datetime('now') WHERE id = ?").run(requestId);
  }

  logSecurityEvent({
    userId: req.user.id,
    eventType: 'DISPUTE_RAISED',
    severity: 'WARN',
    req,
    details: `رفع نزاع على الطلب #${requestId}: ${reason}`,
  });

  return res.status(201).json({
    success: true,
    data: { id: resInsert.lastInsertRowid },
    message: 'تم رفع النزاع بنجاح وستراجعه الإدارة.',
  });
});

module.exports = router;

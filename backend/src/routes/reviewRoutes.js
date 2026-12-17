const express = require('express');
const { z } = require('zod');
const { getDb } = require('../db/database');
const { requireAuth } = require('../middleware/auth');
const { validateBody } = require('../security/validation');
const { createNotification } = require('../services/notificationService');

const router = express.Router();

const reviewSchema = z.object({
  requestId: z.number().int().positive(),
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(500).optional().default(''),
});

router.post('/', requireAuth, validateBody(reviewSchema), (req, res) => {
  const db = getDb();
  const { requestId, rating, comment } = req.validatedBody;

  const request = db.prepare('SELECT * FROM service_requests WHERE id = ?').get(requestId);
  if (!request) {
    return res.status(404).json({ success: false, error: 'الطلب غير موجود.' });
  }
  if (Number(request.requester_id) !== Number(req.user.id)) {
    return res.status(403).json({ success: false, error: 'يمكن لصاحب الطلب فقط تقييم مقدم الخدمة.' });
  }
  if (request.status !== 'completed' || !request.assigned_provider_id) {
    return res.status(400).json({ success: false, error: 'يمكن التقييم بعد إكمال الطلب فقط.' });
  }

  const existing = db.prepare('SELECT id FROM reviews WHERE request_id = ?').get(requestId);
  if (existing) {
    return res.status(409).json({ success: false, error: 'تم تقييم هذا الطلب مسبقاً.' });
  }

  const result = db.prepare(`
    INSERT INTO reviews (request_id, reviewer_id, provider_id, rating, comment)
    VALUES (?, ?, ?, ?, ?)
  `).run(requestId, req.user.id, request.assigned_provider_id, rating, comment);

  createNotification({
    userId: request.assigned_provider_id,
    title: 'تقييم جديد',
    body: `حصلت على تقييم (${rating}/5) على طلب: ${request.title}`,
    type: 'review_added',
    referenceId: requestId,
  });

  const created = db.prepare('SELECT * FROM reviews WHERE id = ?').get(result.lastInsertRowid);
  return res.status(201).json({ success: true, data: created });
});

module.exports = router;

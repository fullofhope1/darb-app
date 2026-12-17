const express = require('express');
const { z } = require('zod');
const { getDb } = require('../../../shared/infrastructure/db');
const { requireAuth } = require('../../../middleware/auth');
const { validateBody } = require('../../../security/validation');

const router = express.Router();

const proposalSchema = z.object({
  nameAr: z.string().trim().min(2).max(80),
  nameEn: z.string().trim().max(80).optional().default(''),
  description: z.string().trim().max(300).optional().default(''),
});

// Suggest a new Category / Department (requires Admin approval)
router.post('/proposals', requireAuth, validateBody(proposalSchema), (req, res) => {
  const db = getDb();
  const { nameAr, nameEn, description } = req.validatedBody;
  const info = db
    .prepare(`
      INSERT INTO category_proposals (proposed_by_id, name_ar, name_en, description, status)
      VALUES (?, ?, ?, ?, 'pending')
    `)
    .run(req.user.id, nameAr, nameEn, description);

  return res.status(201).json({
    success: true,
    data: {
      id: Number(info.lastInsertRowid),
      nameAr,
      status: 'pending',
    },
    message: 'تم إرسال مقترح القسم الجديد لمراجعة وموافقة الإدارة.',
  });
});

router.get('/proposals/my', requireAuth, (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(`
      SELECT id, name_ar AS nameAr, name_en AS nameEn, description, status,
             target_category_id AS targetCategoryId, admin_note AS adminNote, created_at AS createdAt
      FROM category_proposals
      WHERE proposed_by_id = ?
      ORDER BY id DESC
    `)
    .all(req.user.id);
  return res.json({ success: true, data: rows });
});

router.get('/:id/related', (req, res) => {
  const db = getDb();
  const catId = Number(req.params.id);
  const rows = db
    .prepare(`
      SELECT c.id, c.name_ar AS nameAr, c.name_en AS nameEn, c.icon_name AS iconName
      FROM category_relations cr
      JOIN categories c ON c.id = cr.related_category_id
      WHERE cr.category_id = ? AND c.is_active = 1
    `)
    .all(catId);
  return res.json({ success: true, data: rows });
});

module.exports = router;

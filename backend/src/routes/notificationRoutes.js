const express = require('express');
const { getDb } = require('../db/database');
const { requireAuth } = require('../middleware/auth');
const { assertOwnerOrAdmin } = require('../middleware/rbac');

const router = express.Router();

router.get('/', requireAuth, (req, res) => {
  const db = getDb();
  const rows = db.prepare(`
    SELECT id, title, body, type, is_read AS isRead, created_at AS createdAt
    FROM notifications
    WHERE user_id = ?
    ORDER BY id DESC
    LIMIT 50
  `).all(req.user.id);

  return res.json({
    success: true,
    data: rows.map((r) => ({ ...r, isRead: Boolean(r.isRead) })),
  });
});

router.patch('/:id/read', requireAuth, (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const row = db.prepare('SELECT * FROM notifications WHERE id = ?').get(id);
  if (!row) {
    return res.status(404).json({ success: false, error: 'الإشعار غير موجود.' });
  }
  if (!assertOwnerOrAdmin(req, res, row.user_id, 'الإشعار')) return;

  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ?').run(id);
  return res.json({ success: true, message: 'تم تحديث حالة الإشعار.' });
});

module.exports = router;

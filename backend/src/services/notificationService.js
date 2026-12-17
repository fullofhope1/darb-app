const { getDb } = require('../db/database');
const { pushToUser } = require('../realtime/realtimeHub');

function createNotification({ userId, title, body, type = 'system', referenceId = null }) {
  const db = getDb();
  const res = db.prepare(`
    INSERT INTO notifications (user_id, title, body, type)
    VALUES (?, ?, ?, ?)
  `).run(userId, title, body, type);

  const notification = db
    .prepare('SELECT id, title, body, type, is_read AS isRead, created_at AS createdAt FROM notifications WHERE id = ?')
    .get(res.lastInsertRowid);

  if (notification) {
    pushToUser(userId, {
      type: 'notification',
      referenceId,
      notification: { ...notification, isRead: Boolean(notification.isRead) },
    });
  }
  return res.lastInsertRowid;
}

module.exports = {
  createNotification,
};

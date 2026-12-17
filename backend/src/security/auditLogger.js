const { getDb } = require('../db/database');

/**
 * Security Logging & Monitoring service (Section 3.4.11).
 * Records security-relevant events without logging raw passwords, tokens, or secrets.
 */
function logSecurityEvent({ userId = null, eventType, severity = 'INFO', req = null, details = '' }) {
  try {
    const db = getDb();
    const ip = req ? (req.ip || req.socket?.remoteAddress || 'unknown') : 'system';
    const endpoint = req ? `${req.method} ${req.originalUrl}` : 'internal';

    db.prepare(`
      INSERT INTO security_audit_logs (user_id, event_type, severity, ip_address, endpoint, details)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(userId, eventType, severity, ip, endpoint, String(details).slice(0, 500));
  } catch (err) {
    // Never crash application flow due to audit logging failure
    console.error('[AUDIT_LOG_ERROR]', err.message);
  }
}

module.exports = {
  logSecurityEvent,
};

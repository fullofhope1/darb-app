const { getDb } = require('../../db/database');
const { logSecurityEvent } = require('../../security/auditLogger');

function ipBlacklistMiddleware(req, res, next) {
  try {
    const ip = req.ip || req.socket?.remoteAddress || '';
    if (!ip) return next();
    const db = getDb();
    const blocked = db.prepare('SELECT id, reason FROM ip_blacklist WHERE ip_address = ?').get(ip);
    if (blocked) {
      logSecurityEvent({
        eventType: 'IP_BLACKLIST_BLOCK',
        severity: 'HIGH',
        ipAddress: ip,
        metadata: { path: req.originalUrl, reason: blocked.reason },
      });
      return res.status(403).json({
        success: false,
        error: { code: 'IP_BLOCKED', message: 'Access denied by DARB Security Operations Center.' },
      });
    }
  } catch {
    // Fail open only if table not initialized yet
  }
  return next();
}

module.exports = { ipBlacklistMiddleware };

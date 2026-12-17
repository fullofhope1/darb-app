const { verifyAccessToken } = require('../security/jwt');
const { getDb } = require('../db/database');
const { logSecurityEvent } = require('../security/auditLogger');

function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      success: false,
      error: 'مطلوب رمز مصادقة صالح للوصول إلى هذا المورد.',
    });
  }

  const token = authHeader.slice(7).trim();
  try {
    const payload = verifyAccessToken(token);
    const db = getDb();
    const user = db.prepare(`
      SELECT id, full_name, email, role, is_provider, kyc_status, is_verified,
             is_active, mfa_enabled, city, latitude, longitude, preferred_lang
      FROM users
      WHERE id = ?
    `).get(Number(payload.sub));

    if (!user || !user.is_active) {
      logSecurityEvent({
        userId: payload.sub ? Number(payload.sub) : null,
        eventType: 'UNAUTHORIZED_INACTIVE_USER',
        severity: 'WARN',
        req,
        details: 'محاولة وصول بحساب غير نشط أو غير موجود.',
      });
      return res.status(401).json({
        success: false,
        error: 'الحساب غير نشط أو الجلسة غير صالحة.',
      });
    }

    req.user = user;
    req.tokenPayload = payload;
    return next();
  } catch (err) {
    logSecurityEvent({
      eventType: 'INVALID_ACCESS_TOKEN',
      severity: 'WARN',
      req,
      details: err.message,
    });
    return res.status(401).json({
      success: false,
      error: 'انتهت صلاحية الجلسة أو الرمز غير صالح.',
    });
  }
}

module.exports = {
  requireAuth,
};

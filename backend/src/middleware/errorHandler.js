const env = require('../config/env');
const { logSecurityEvent } = require('../security/auditLogger');

function notFoundHandler(req, res) {
  res.status(404).json({
    success: false,
    error: 'نقطة النهاية المطلوبة غير موجودة.',
  });
}

function errorHandler(err, req, res, _next) {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({
      success: false,
      error: 'صيغة JSON المرسلة غير صالحة.',
    });
  }

  logSecurityEvent({
    userId: req.user?.id || null,
    eventType: 'SERVER_ERROR',
    severity: 'WARN',
    req,
    details: err?.message || 'Unknown error',
  });

  const statusCode = err?.statusCode || 500;
  // Never expose stack traces or internal details to client (OWASP Security Misconfiguration)
  return res.status(statusCode).json({
    success: false,
    error: statusCode >= 500
      ? 'حدث خطأ داخلي في الخادم. يرجى المحاولة لاحقاً.'
      : (err.message || 'طلب غير صالح.'),
    ...(env.nodeEnv === 'development' && statusCode < 500 ? { code: err.code } : {}),
  });
}

module.exports = {
  notFoundHandler,
  errorHandler,
};

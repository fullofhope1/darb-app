const { logSecurityEvent } = require('./auditLogger');

const DANGEROUS_PATTERNS = [
  /<\s*(script|iframe|svg|object|embed)\b/i,
  /javascript\s*:|data\s*:\s*text\/html/i,
  /\bon(error|load|click|mouseover|focus|submit)\s*=/i,
  /\bsrcdoc\s*=/i,
  /(\bunion\s+all\s+select\b|\bunion\s+select\b|\bdrop\s+table\b|\bdelete\s+from\b|\bwaitfor\s+delay\b|\bsleep\s*\(|\bxp_cmdshell\b|'\s*or\s*'?\d+'?\s*=\s*'?\d+|;\s*--)/i,
  /(\$\{.*\}|\|\|\s*cat\b|;\s*rm\s+-rf|\.\.[/\\])/i,
];

function containsMaliciousPayload(value) {
  if (typeof value === 'string') {
    return DANGEROUS_PATTERNS.some((pattern) => pattern.test(value));
  }
  if (Array.isArray(value)) {
    return value.some(containsMaliciousPayload);
  }
  if (value && typeof value === 'object') {
    return Object.values(value).some(containsMaliciousPayload);
  }
  return false;
}

/**
 * Global input inspection + Zod schema validation middleware (Section 3.4.7).
 */
function validateBody(schema) {
  return (req, res, next) => {
    if (containsMaliciousPayload(req.body)) {
      logSecurityEvent({
        userId: req.user?.id || null,
        eventType: 'MALICIOUS_INPUT_BLOCKED',
        severity: 'HIGH',
        req,
        details: 'تم رفض مدخلات مشبوهة (XSS / SQLi / Command Injection pattern).',
      });
      return res.status(400).json({
        success: false,
        error: 'تم رفض الطلب لاحتوائه على مدخلات غير آمنة أو غير صالحة.',
      });
    }

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: 'بيانات الإدخال غير صالحة.',
        details: parsed.error.issues.map((i) => ({
          field: i.path.join('.'),
          message: i.message,
        })),
      });
    }

    req.validatedBody = parsed.data;
    return next();
  };
}

function validateQuerySafety(req, res, next) {
  if (containsMaliciousPayload(req.query) || containsMaliciousPayload(req.params)) {
    logSecurityEvent({
      userId: req.user?.id || null,
      eventType: 'MALICIOUS_QUERY_BLOCKED',
      severity: 'HIGH',
      req,
      details: 'تم رفض معاملات استعلام مشبوهة.',
    });
    return res.status(400).json({
      success: false,
      error: 'معاملات الطلب غير صالحة.',
    });
  }
  return next();
}

module.exports = {
  validateBody,
  validateQuerySafety,
  containsMaliciousPayload,
};

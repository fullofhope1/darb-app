const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const env = require('../config/env');
const { logSecurityEvent } = require('../security/auditLogger');

function createSecurityMiddleware() {
  const helmetMiddleware = helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        objectSrc: ["'none'"],
      },
    },
    hsts: env.enableTls
      ? { maxAge: 31536000, includeSubDomains: true, preload: true }
      : false,
  });

  const explicitOrigins = env.corsOrigins.filter((o) => o && o !== '*');
  const selfOrigins = new Set([
    ...explicitOrigins,
    `http://127.0.0.1:${env.port}`,
    `http://localhost:${env.port}`,
    'http://127.0.0.1:8080',
    'http://localhost:8080',
  ]);
  const devLoopbackRegex = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/;

  const corsMiddleware = cors({
    origin: (origin, callback) => {
      const isAllowedExplicit = !origin || selfOrigins.has(origin);
      const isAllowedDevLoopback = !env.isProd && origin && devLoopbackRegex.test(origin);
      if (isAllowedExplicit || isAllowedDevLoopback) {
        return callback(null, true);
      }
      logSecurityEvent({
        eventType: 'CORS_ORIGIN_BLOCKED',
        severity: 'WARN',
        details: `تم حظر طلب من أصل غير مصرح به: ${String(origin).slice(0, 120)}`,
      });
      const err = new Error('Not allowed by CORS policy');
      err.statusCode = 403;
      return callback(err);
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: false,
  });

  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: Number(process.env.API_RATE_LIMIT_MAX || 300),
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
      logSecurityEvent({
        userId: req.user?.id || null,
        eventType: 'API_RATE_LIMIT_EXCEEDED',
        severity: 'WARN',
        req,
        details: 'تجاوز الحد الأقصى لطلبات واجهة برمجة التطبيقات.',
      });
      res.status(429).json({
        success: false,
        error: 'تم تجاوز الحد المسموح للطلبات. يرجى المحاولة لاحقاً.',
      });
    },
  });

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: Number(process.env.AUTH_RATE_LIMIT_MAX || 30),
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
      logSecurityEvent({
        eventType: 'AUTH_RATE_LIMIT_EXCEEDED',
        severity: 'HIGH',
        req,
        details: 'محاولات متكررة لتسجيل الدخول أو المصادقة.',
      });
      res.status(429).json({
        success: false,
        error: 'محاولات مصادقة كثيرة جداً. يرجى الانتظار والمحاولة لاحقاً.',
      });
    },
  });

  return {
    helmetMiddleware,
    corsMiddleware,
    apiLimiter,
    authLimiter,
  };
}

module.exports = {
  createSecurityMiddleware,
};

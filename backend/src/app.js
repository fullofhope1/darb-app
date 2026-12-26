const path = require('node:path');
const express = require('express');
const { createSecurityMiddleware } = require('./middleware/securityHeaders');
const { validateQuerySafety } = require('./security/validation');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');
const { registerNotificationSubscribers } = require('./modules/notifications/DomainEventSubscribers');

const authRoutes = require('./routes/authRoutes');
const categoryRoutes = require('./routes/categoryRoutes');
const catalogExtensionsRoutes = require('./modules/catalog/presentation/catalogExtensionsRoutes');
const serviceRoutes = require('./routes/serviceRoutes');
const requestRoutes = require('./routes/requestRoutes');
const chatRoutes = require('./routes/chatRoutes');
const conversationsRoutes = require('./modules/execution_chat/presentation/conversationsRoutes');
const reviewRoutes = require('./routes/reviewRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const businessRoutes = require('./routes/businessRoutes');
const monetizationRoutes = require('./modules/monetization/presentation/monetizationRoutes');
const mediaRoutes = require('./modules/media/presentation/mediaRoutes');
const trustRoutes = require('./modules/trust_kyc/presentation/trustRoutes');
const adminRoutes = require('./routes/adminRoutes');
const { initEnterpriseTables } = require('./modules/enterprise/enterpriseDb');
const { ipBlacklistMiddleware } = require('./modules/enterprise/ipBlacklistMiddleware');
const { enterprisePublicRoutes, enterpriseAdminRoutes } = require('./modules/enterprise/enterpriseRoutes');

function createApp() {
  initEnterpriseTables();
  registerNotificationSubscribers();

  const app = express();
  app.set('trust proxy', 1);
  const { helmetMiddleware, corsMiddleware, apiLimiter, authLimiter } = createSecurityMiddleware();

  app.disable('x-powered-by');
  app.use(helmetMiddleware);
  app.use(corsMiddleware);
  app.use('/api', ipBlacklistMiddleware);
  app.use('/api', apiLimiter);

  // Media upload allows larger base64 payloads (up to 8MB JSON for 5MB files) before global 100kb limit
  app.use('/api/v1/media', express.json({ limit: '8mb' }), validateQuerySafety, mediaRoutes);

  app.use(express.json({ limit: '100kb' }));
  app.use(validateQuerySafety);

  app.get('/health', (_req, res) => {
    res.json({
      success: true,
      service: 'darb-marketplace-api',
      status: 'healthy',
      timestamp: new Date().toISOString(),
    });
  });

  // Redirect root URL directly to the Web Admin Portal
  app.get('/', (_req, res) => res.redirect('/admin'));

  // Standalone Web Admin Dashboard (Strictly separated from mobile client/provider app)
  app.use('/admin', express.static(path.resolve(__dirname, '../public/admin')));

  // Application API v1 (Modular DDD Bounded Contexts)
  app.use('/api/v1/auth/login', authLimiter);
  app.use('/api/v1/auth/register', authLimiter);
  app.use('/api/v1/auth/mfa/verify', authLimiter);
  app.use('/api/v1/auth/forgot-password', authLimiter);
  app.use('/api/v1/auth/reset-password', authLimiter);
  app.use('/api/v1/auth/otp', authLimiter);
  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/categories', categoryRoutes);
  app.use('/api/v1/categories', catalogExtensionsRoutes);
  app.use('/api/v1/services', serviceRoutes);
  app.use('/api/v1/requests', requestRoutes);
  app.use('/api/v1/requests', chatRoutes);
  app.use('/api/v1/conversations', conversationsRoutes);
  app.use('/api/v1/reviews', reviewRoutes);
  app.use('/api/v1/notifications', notificationRoutes);
  app.use('/api/v1/business', businessRoutes);
  app.use('/api/v1/monetization', monetizationRoutes);
  app.use('/api/v1/enterprise', enterprisePublicRoutes);
  app.use('/api/v1/admin/enterprise', enterpriseAdminRoutes);
  app.use('/api/v1/admin', adminRoutes);
  app.use('/api/v1', trustRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

module.exports = { createApp };

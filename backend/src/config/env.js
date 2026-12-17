const crypto = require('node:crypto');
const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const isProd = process.env.NODE_ENV === 'production';

function resolveSecret(envVar, devFallbackLabel) {
  const val = process.env[envVar];
  if (val && val.length >= 32) return val;
  if (isProd) {
    throw new Error(`FATAL: Environment variable ${envVar} must be set (min 32 chars) in production.`);
  }
  // Deterministic dev secret per machine/workspace so restarts keep tokens valid in dev
  return crypto.createHash('sha256').update(`dev-only-${devFallbackLabel}-sec-marketplace`).digest('hex');
}

function resolveAesKey() {
  const raw = process.env.DATA_ENCRYPTION_KEY;
  if (raw && /^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, 'hex');
  }
  if (isProd) {
    throw new Error('FATAL: DATA_ENCRYPTION_KEY must be a 64-char hex string (256-bit) in production.');
  }
  return crypto.createHash('sha256').update('dev-only-aes-256-gcm-key-sec-marketplace').digest();
}

module.exports = {
  port: Number(process.env.PORT || 3000),
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd,
  dbPath: process.env.DB_PATH || path.resolve(__dirname, '../../data/marketplace.db'),
  enableTls: process.env.ENABLE_TLS === 'true',
  tlsKeyPath: process.env.TLS_KEY_PATH || path.resolve(__dirname, '../../certs/server.key'),
  tlsCertPath: process.env.TLS_CERT_PATH || path.resolve(__dirname, '../../certs/server.cert'),
  jwtAccessSecret: resolveSecret('JWT_ACCESS_SECRET', 'jwt-access'),
  jwtRefreshSecret: resolveSecret('JWT_REFRESH_SECRET', 'jwt-refresh'),
  accessTokenTtl: process.env.ACCESS_TOKEN_TTL || '15m',
  refreshTokenTtl: process.env.REFRESH_TOKEN_TTL || '7d',
  aesKey: resolveAesKey(),
  corsOrigins: (process.env.CORS_ORIGINS || '*').split(',').map((s) => s.trim()),
};

const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { getDb } = require('../db/database');
const { sha256 } = require('./crypto');

function signAccessToken(user) {
  const jti = crypto.randomUUID();
  return jwt.sign(
    {
      sub: String(user.id),
      email: user.email,
      role: user.role,
      type: 'access',
      jti,
    },
    env.jwtAccessSecret,
    { expiresIn: env.accessTokenTtl, issuer: 'secure-marketplace-api' }
  );
}

function signMfaTempToken(user) {
  return jwt.sign(
    {
      sub: String(user.id),
      role: user.role,
      type: 'mfa_pending',
      jti: crypto.randomUUID(),
    },
    env.jwtAccessSecret,
    { expiresIn: '5m', issuer: 'secure-marketplace-api' }
  );
}

function issueRefreshToken(user) {
  const db = getDb();
  const jti = crypto.randomUUID();
  const token = jwt.sign(
    {
      sub: String(user.id),
      type: 'refresh',
      jti,
    },
    env.jwtRefreshSecret,
    { expiresIn: env.refreshTokenTtl, issuer: 'secure-marketplace-api' }
  );

  const decoded = jwt.decode(token);
  const expiresAt = new Date(decoded.exp * 1000).toISOString();

  db.prepare(`
    INSERT INTO refresh_tokens (user_id, jti, token_hash, expires_at)
    VALUES (?, ?, ?, ?)
  `).run(user.id, jti, sha256(token), expiresAt);

  return token;
}

function verifyAccessToken(token) {
  const payload = jwt.verify(token, env.jwtAccessSecret, { issuer: 'secure-marketplace-api' });
  if (payload.type !== 'access') {
    throw new Error('Invalid token type');
  }
  const db = getDb();
  const revoked = db.prepare('SELECT jti FROM revoked_access_tokens WHERE jti = ?').get(payload.jti);
  if (revoked) {
    throw new Error('Token has been revoked');
  }
  return payload;
}

function verifyMfaTempToken(token) {
  const payload = jwt.verify(token, env.jwtAccessSecret, { issuer: 'secure-marketplace-api' });
  if (payload.type !== 'mfa_pending') {
    throw new Error('Invalid MFA token type');
  }
  return payload;
}

function rotateRefreshToken(oldToken) {
  const payload = jwt.verify(oldToken, env.jwtRefreshSecret, { issuer: 'secure-marketplace-api' });
  if (payload.type !== 'refresh') {
    throw new Error('Invalid refresh token type');
  }

  const db = getDb();
  const record = db.prepare(`
    SELECT id, user_id, jti, token_hash, expires_at, revoked_at
    FROM refresh_tokens
    WHERE jti = ?
  `).get(payload.jti);

  if (!record || record.revoked_at || record.token_hash !== sha256(oldToken)) {
    // Possible token reuse attack -> revoke all user refresh tokens
    if (payload.sub) {
      db.prepare("UPDATE refresh_tokens SET revoked_at = datetime('now') WHERE user_id = ? AND revoked_at IS NULL")
        .run(Number(payload.sub));
    }
    throw new Error('Refresh token revoked or invalid');
  }

  if (new Date(record.expires_at) <= new Date()) {
    throw new Error('Refresh token expired');
  }

  // Revoke old refresh token (Refresh Token Rotation)
  db.prepare("UPDATE refresh_tokens SET revoked_at = datetime('now') WHERE id = ?").run(record.id);

  const user = db.prepare('SELECT id, email, role, is_active FROM users WHERE id = ?').get(record.user_id);
  if (!user || !user.is_active) {
    throw new Error('User inactive or not found');
  }

  return {
    user,
    accessToken: signAccessToken(user),
    refreshToken: issueRefreshToken(user),
  };
}

function revokeSessionTokens({ accessTokenPayload, refreshToken, userId }) {
  const db = getDb();
  if (accessTokenPayload?.jti && accessTokenPayload?.exp) {
    const expIso = new Date(accessTokenPayload.exp * 1000).toISOString();
    db.prepare(`
      INSERT OR IGNORE INTO revoked_access_tokens (jti, expires_at)
      VALUES (?, ?)
    `).run(accessTokenPayload.jti, expIso);
  }

  if (refreshToken) {
    db.prepare("UPDATE refresh_tokens SET revoked_at = datetime('now') WHERE token_hash = ? AND revoked_at IS NULL")
      .run(sha256(refreshToken));
  } else if (userId) {
    db.prepare("UPDATE refresh_tokens SET revoked_at = datetime('now') WHERE user_id = ? AND revoked_at IS NULL")
      .run(userId);
  }
}

module.exports = {
  signAccessToken,
  signMfaTempToken,
  issueRefreshToken,
  verifyAccessToken,
  verifyMfaTempToken,
  rotateRefreshToken,
  revokeSessionTokens,
};

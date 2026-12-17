const bcrypt = require('bcryptjs');

const BCRYPT_ROUNDS = 12;

/**
 * Validates password complexity per OWASP Password Storage & Authentication guidelines.
 */
function validatePasswordStrength(password) {
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    return 'يجب أن تتكون كلمة المرور من 8 إلى 128 حرفاً.';
  }
  if (!/[a-z]/.test(password)) {
    return 'يجب أن تحتوي كلمة المرور على حرف صغير واحد على الأقل.';
  }
  if (!/[A-Z]/.test(password)) {
    return 'يجب أن تحتوي كلمة المرور على حرف كبير واحد على الأقل.';
  }
  if (!/[0-9]/.test(password)) {
    return 'يجب أن تحتوي كلمة المرور على رقم واحد على الأقل.';
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return 'يجب أن تحتوي كلمة المرور على رمز خاص واحد على الأقل (مثل !@#$).';
  }
  return null;
}

/**
 * Hashes password securely using bcrypt with per-user salt (Section 3.4.6).
 */
async function hashPassword(plainPassword) {
  return bcrypt.hash(plainPassword, BCRYPT_ROUNDS);
}

/**
 * Verifies plaintext password against stored bcrypt hash.
 */
async function verifyPassword(plainPassword, passwordHash) {
  if (!plainPassword || !passwordHash) return false;
  return bcrypt.compare(plainPassword, passwordHash);
}

module.exports = {
  validatePasswordStrength,
  hashPassword,
  verifyPassword,
};

const crypto = require('node:crypto');
const express = require('express');
const { z } = require('zod');
const { getDb } = require('../db/database');
const { encryptAtRest, decryptAtRest, sha256 } = require('../security/crypto');
const { validatePasswordStrength, hashPassword, verifyPassword } = require('../security/password');
const { generateTotpSecret, verifyTotpCode, buildOtpAuthUri } = require('../security/totp');
const {
  signAccessToken,
  signMfaTempToken,
  issueRefreshToken,
  verifyMfaTempToken,
  rotateRefreshToken,
  revokeSessionTokens,
} = require('../security/jwt');
const { validateBody } = require('../security/validation');
const { logSecurityEvent } = require('../security/auditLogger');
const { requireAuth } = require('../middleware/auth');
const { generateNumericOtp, deliverOtp } = require('../services/otpDeliveryService');
const { createNotification } = require('../services/notificationService');
const { pushToUsers } = require('../realtime/realtimeHub');
const { toSafeUser } = require('../modules/identity/domain/UserMapper');

const router = express.Router();

function generateReferralCode() {
  return `DARB-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

const registerSchema = z.object({
  fullName: z.string().trim().min(3, 'الاسم الكامل يجب أن لا يقل عن 3 أحرف').max(80),
  email: z.string().trim().email('صيغة البريد الإلكتروني غير صحيحة').toLowerCase(),
  phone: z.string().trim().min(7, 'رقم الهاتف غير صالح').max(20),
  password: z.string().min(8).max(128),
  enableProvider: z.boolean().optional().default(false),
  categoryIds: z.array(z.number().int().positive()).optional().default([]),
  bio: z.string().trim().max(500).optional().default(''),
  specialty: z.string().trim().max(120).optional().default(''),
  workMode: z.enum(['remote', 'onsite', 'both']).optional().default('both'),
  experienceYears: z.number().int().min(0).max(60).optional().default(1),
  referralCode: z.string().trim().max(24).optional().default(''),
  country: z.string().trim().max(50).optional().default('اليمن'),
  governorate: z.string().trim().max(60).optional().default('صنعاء'),
  district: z.string().trim().max(60).optional().default('السبعين'),
  city: z.string().trim().max(50).optional().default('صنعاء'),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  preferredLang: z.enum(['ar', 'en']).optional().default('ar'),
});

const loginSchema = z.object({
  email: z.string().trim().email('صيغة البريد الإلكتروني غير صحيحة').toLowerCase(),
  password: z.string().min(1, 'كلمة المرور مطلوبة').max(128),
});

const mfaVerifySchema = z.object({
  mfaTempToken: z.string().min(10),
  code: z.string().trim().regex(/^\d{6}$/),
});

const mfaCodeSchema = z.object({
  code: z.string().trim().regex(/^\d{6}$/),
});

const otpSendSchema = z.object({
  channel: z.enum(['email', 'sms', 'whatsapp']),
});

const otpVerifySchema = z.object({
  channel: z.enum(['email', 'sms', 'whatsapp']),
  code: z.string().trim().regex(/^\d{6}$/),
});

const forgotPasswordSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  channel: z.enum(['email', 'sms', 'whatsapp']).optional().default('email'),
});

const resetPasswordSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  code: z.string().trim().regex(/^\d{6}$/),
  newPassword: z.string().min(8).max(128),
});

const providerOnboardingSchema = z.object({
  enableProvider: z.boolean().default(true),
  specialty: z.string().trim().min(3).max(120),
  bio: z.string().trim().max(500).optional().default(''),
  categoryIds: z.array(z.number().int().positive()).min(1, 'اختر قسماً واحداً على الأقل'),
  workMode: z.enum(['remote', 'onsite', 'both']).optional().default('both'),
  experienceYears: z.number().int().min(0).max(60).optional().default(1),
  governorate: z.string().trim().max(60).optional(),
  district: z.string().trim().max(60).optional(),
  city: z.string().trim().max(50).optional(),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  serviceRadiusKm: z.number().int().min(1).max(500).optional().default(25),
  kycDocType: z.enum(['national_id', 'passport', 'commercial_reg', '']).optional().default(''),
  kycDocNumber: z.string().trim().max(80).optional().default(''),
  kycNotes: z.string().trim().max(300).optional().default(''),
  kycDocMediaId: z.number().int().positive().nullable().optional(),
});

const updateProfileSchema = z.object({
  fullName: z.string().trim().min(3).max(80).optional(),
  phone: z.string().trim().min(7).max(20).optional(),
  bio: z.string().trim().max(500).optional(),
  specialty: z.string().trim().max(120).optional(),
  workMode: z.enum(['remote', 'onsite', 'both']).optional(),
  experienceYears: z.number().int().min(0).max(60).optional(),
  country: z.string().trim().max(50).optional(),
  governorate: z.string().trim().max(60).optional(),
  district: z.string().trim().max(60).optional(),
  city: z.string().trim().max(50).optional(),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  serviceRadiusKm: z.number().int().min(1).max(500).optional(),
  preferredLang: z.enum(['ar', 'en']).optional(),
});

const refreshSchema = z.object({
  refreshToken: z.string().min(10),
});

async function safeDeliverOtp(params) {
  try {
    return await deliverOtp(params);
  } catch (err) {
    return {
      deliveredVia: 'failed',
      channel: params.channel,
      error: `فشل الإرسال: ${err.message}`,
    };
  }
}

// Register (Unified dual-role user account; never allows self-registering as admin)
router.post('/register', validateBody(registerSchema), async (req, res, next) => {
  try {
    const {
      fullName,
      email,
      phone,
      password,
      enableProvider,
      categoryIds,
      bio,
      specialty,
      workMode,
      experienceYears,
      referralCode,
      country,
      governorate,
      district,
      city,
      latitude,
      longitude,
      preferredLang,
    } = req.validatedBody;

    const strengthErr = validatePasswordStrength(password);
    if (strengthErr) {
      return res.status(400).json({ success: false, error: strengthErr });
    }

    const db = getDb();
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (existing) {
      return res.status(409).json({ success: false, error: 'البريد الإلكتروني مسجل مسبقاً.' });
    }

    let referrer = null;
    if (referralCode) {
      referrer = db.prepare('SELECT id FROM users WHERE referral_code = ? AND is_active = 1').get(referralCode.toUpperCase());
    }

    const passwordHash = await hashPassword(password);
    const phoneEncrypted = encryptAtRest(phone);
    const newReferralCode = generateReferralCode();

    const result = db.prepare(`
      INSERT INTO users (
        full_name, email, phone_encrypted, password_hash, role, is_provider,
        bio, specialty, work_mode, experience_years, referral_code, referred_by_user_id,
        country, governorate, district, city, latitude, longitude, preferred_lang
      )
      VALUES (?, ?, ?, ?, 'user', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      fullName,
      email,
      phoneEncrypted,
      passwordHash,
      enableProvider ? 1 : 0,
      bio,
      specialty,
      workMode,
      experienceYears,
      newReferralCode,
      referrer ? referrer.id : null,
      country,
      governorate,
      district,
      city,
      latitude ?? null,
      longitude ?? null,
      preferredLang
    );

    const userId = result.lastInsertRowid;

    if (referrer && Number(referrer.id) !== Number(userId)) {
      db.prepare(`
        INSERT OR IGNORE INTO referrals (referrer_id, referred_id, referral_code, status, reward_type, reward_value)
        VALUES (?, ?, ?, 'pending', 'subscription_days', 30)
      `).run(referrer.id, userId, referralCode.toUpperCase());
    }

    if (enableProvider) {
      const linkCat = db.prepare('INSERT OR IGNORE INTO provider_categories (user_id, category_id) VALUES (?, ?)');
      for (const cid of categoryIds) {
        linkCat.run(userId, cid);
      }
      const freePlan = db.prepare("SELECT id FROM subscription_plans WHERE code = 'free'").get();
      if (freePlan) {
        db.prepare(`
          INSERT INTO provider_subscriptions (user_id, plan_id, status, payment_ref, starts_at, expires_at)
          VALUES (?, ?, 'active', 'FREE-AUTO', datetime('now'), datetime('now', '+30 days'))
        `).run(userId, freePlan.id);
      }
    }

    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    const accessToken = signAccessToken(user);
    const refreshToken = issueRefreshToken(user);

    // Automatically generate & send Email Verification OTP on registration
    const verifyCode = generateNumericOtp();
    const verifyExpires = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    db.prepare(`
      INSERT INTO otp_codes (user_id, channel, target, purpose, code_hash, expires_at)
      VALUES (?, 'email', ?, 'verify_account', ?, ?)
    `).run(user.id, user.email, sha256(verifyCode), verifyExpires);

    const emailOtpDelivery = await safeDeliverOtp({
      channel: 'email',
      target: user.email,
      code: verifyCode,
      purposeLabel: 'تأكيد البريد الإلكتروني للحساب الجديد',
    });

    logSecurityEvent({
      userId: user.id,
      eventType: 'USER_REGISTERED',
      severity: 'INFO',
      req,
      details: `تسجيل حساب درب جديد (مقدم خدمة=${enableProvider}) وإرسال OTP (${emailOtpDelivery.deliveredVia}).`,
    });

    return res.status(201).json({
      success: true,
      data: {
        user: toSafeUser(db, user),
        accessToken,
        refreshToken,
        emailOtpDelivery,
      },
    });
  } catch (err) {
    return next(err);
  }
});

// Login + Lockout + MFA Challenge
router.post('/login', validateBody(loginSchema), async (req, res, next) => {
  try {
    const { email, password } = req.validatedBody;
    const db = getDb();
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);

    if (!user) {
      logSecurityEvent({
        eventType: 'LOGIN_FAILED_UNKNOWN_EMAIL',
        severity: 'WARN',
        req,
        details: `محاولة دخول ببريد غير مسجل: ${email}`,
      });
      return res.status(401).json({ success: false, error: 'بيانات الدخول غير صحيحة.' });
    }

    if (!user.is_active) {
      return res.status(403).json({ success: false, error: 'تم تعطيل هذا الحساب من قبل الإدارة.' });
    }

    if (user.locked_until && new Date(user.locked_until) > new Date()) {
      return res.status(423).json({
        success: false,
        error: 'تم قفل الحساب مؤقتاً بسبب تكرار المحاولات الفاشلة. حاول بعد 15 دقيقة.',
      });
    }

    const valid = await verifyPassword(password, user.password_hash);
    if (!valid) {
      const attempts = (user.failed_login_attempts || 0) + 1;
      const lockUntil = attempts >= 5 ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : null;
      db.prepare('UPDATE users SET failed_login_attempts = ?, locked_until = ? WHERE id = ?')
        .run(attempts, lockUntil, user.id);

      logSecurityEvent({
        userId: user.id,
        eventType: lockUntil ? 'ACCOUNT_LOCKED' : 'LOGIN_FAILED',
        severity: lockUntil ? 'HIGH' : 'WARN',
        req,
        details: `كلمة مرور خاطئة (المحاولة ${attempts}).`,
      });
      return res.status(401).json({ success: false, error: 'بيانات الدخول غير صحيحة.' });
    }

    db.prepare('UPDATE users SET failed_login_attempts = 0, locked_until = NULL WHERE id = ?').run(user.id);

    if (user.mfa_enabled) {
      const mfaTempToken = signMfaTempToken(user);
      return res.json({ success: true, data: { mfaRequired: true, mfaTempToken } });
    }

    const accessToken = signAccessToken(user);
    const refreshToken = issueRefreshToken(user);
    logSecurityEvent({ userId: user.id, eventType: 'LOGIN_SUCCESS', severity: 'INFO', req, details: 'تسجيل دخول ناجح.' });

    return res.json({
      success: true,
      data: {
        mfaRequired: false,
        user: toSafeUser(db, user),
        accessToken,
        refreshToken,
      },
    });
  } catch (err) {
    return next(err);
  }
});

// Verify TOTP MFA
router.post('/mfa/verify', validateBody(mfaVerifySchema), (req, res) => {
  const { mfaTempToken, code } = req.validatedBody;
  let payload;
  try {
    payload = verifyMfaTempToken(mfaTempToken);
  } catch {
    return res.status(401).json({ success: false, error: 'انتهت صلاحية جلسة التحقق الثنائي.' });
  }

  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(payload.sub));
  if (!user || !user.mfa_enabled || !user.mfa_secret_encrypted) {
    return res.status(400).json({ success: false, error: 'المصادقة متعددة العوامل غير مفعلة.' });
  }

  const secret = decryptAtRest(user.mfa_secret_encrypted);
  if (!verifyTotpCode(secret, code)) {
    logSecurityEvent({ userId: user.id, eventType: 'MFA_VERIFICATION_FAILED', severity: 'HIGH', req, details: 'رمز MFA خاطئ.' });
    return res.status(401).json({ success: false, error: 'رمز التحقق غير صحيح.' });
  }

  return res.json({
    success: true,
    data: {
      user: toSafeUser(db, user),
      accessToken: signAccessToken(user),
      refreshToken: issueRefreshToken(user),
    },
  });
});

router.post('/mfa/setup', requireAuth, (req, res) => {
  const secret = generateTotpSecret();
  const db = getDb();
  db.prepare('UPDATE users SET mfa_secret_encrypted = ? WHERE id = ?').run(encryptAtRest(secret), req.user.id);
  return res.json({
    success: true,
    data: { secret, otpauthUri: buildOtpAuthUri(req.user.email, secret, 'DARB') },
  });
});

router.post('/mfa/enable', requireAuth, validateBody(mfaCodeSchema), (req, res) => {
  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!user.mfa_secret_encrypted) {
    return res.status(400).json({ success: false, error: 'يرجى بدء إعداد MFA أولاً.' });
  }
  if (!verifyTotpCode(decryptAtRest(user.mfa_secret_encrypted), req.validatedBody.code)) {
    return res.status(400).json({ success: false, error: 'رمز التحقق غير صحيح.' });
  }
  db.prepare('UPDATE users SET mfa_enabled = 1 WHERE id = ?').run(user.id);
  logSecurityEvent({ userId: user.id, eventType: 'MFA_ENABLED', severity: 'INFO', req, details: 'تفعيل MFA.' });
  return res.json({ success: true, message: 'تم تفعيل المصادقة متعددة العوامل.' });
});

router.post('/mfa/disable', requireAuth, (req, res) => {
  const db = getDb();
  db.prepare('UPDATE users SET mfa_enabled = 0, mfa_secret_encrypted = NULL WHERE id = ?').run(req.user.id);
  return res.json({ success: true, message: 'تم تعطيل المصادقة متعددة العوامل.' });
});

// Multi-channel OTP Send (Email / SMS / WhatsApp)
router.post('/otp/send', requireAuth, validateBody(otpSendSchema), async (req, res, next) => {
  try {
    const db = getDb();
    const user = db.prepare('SELECT id, email, phone_encrypted FROM users WHERE id = ?').get(req.user.id);
    const { channel } = req.validatedBody;
    const target = channel === 'email' ? user.email : decryptAtRest(user.phone_encrypted);

    const code = generateNumericOtp();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

    db.prepare("UPDATE otp_codes SET used_at = datetime('now') WHERE user_id = ? AND channel = ? AND purpose = 'verify_account' AND used_at IS NULL")
      .run(user.id, channel);
    db.prepare(`
      INSERT INTO otp_codes (user_id, channel, target, purpose, code_hash, expires_at)
      VALUES (?, ?, ?, 'verify_account', ?, ?)
    `).run(user.id, channel, target, sha256(code), expiresAt);

    const delivery = await safeDeliverOtp({
      channel,
      target,
      code,
      purposeLabel: 'توثيق الحساب',
    });

    logSecurityEvent({
      userId: user.id,
      eventType: 'ACCOUNT_OTP_SENT',
      severity: 'INFO',
      req,
      details: `إرسال OTP عبر (${channel} -> ${delivery.deliveredVia}).`,
    });

    return res.json({ success: true, message: 'تم إرسال رمز التحقق.', data: delivery });
  } catch (err) {
    return next(err);
  }
});

// Multi-channel OTP Confirm (Email / SMS / WhatsApp)
router.post('/otp/verify', requireAuth, validateBody(otpVerifySchema), (req, res) => {
  const db = getDb();
  const { channel, code } = req.validatedBody;
  const otpRow = db.prepare(`
    SELECT * FROM otp_codes
    WHERE user_id = ? AND channel = ? AND purpose = 'verify_account' AND used_at IS NULL
    ORDER BY id DESC LIMIT 1
  `).get(req.user.id, channel);

  if (!otpRow || new Date(otpRow.expires_at) <= new Date() || otpRow.code_hash !== sha256(code)) {
    return res.status(400).json({ success: false, error: 'رمز التحقق غير صحيح أو منتهي الصلاحية.' });
  }

  db.prepare("UPDATE otp_codes SET used_at = datetime('now') WHERE id = ?").run(otpRow.id);
  if (channel === 'email') {
    db.prepare('UPDATE users SET email_verified = 1 WHERE id = ?').run(req.user.id);
  } else {
    db.prepare('UPDATE users SET phone_verified = 1 WHERE id = ?').run(req.user.id);
  }

  logSecurityEvent({
    userId: req.user.id,
    eventType: 'ACCOUNT_OTP_VERIFIED',
    severity: 'INFO',
    req,
    details: `توثيق الحساب عبر قناة (${channel}).`,
  });

  return res.json({ success: true, message: 'تم التوثيق بنجاح.' });
});

// Forgot Password via Email / SMS / WhatsApp
router.post('/forgot-password', validateBody(forgotPasswordSchema), async (req, res, next) => {
  try {
    const db = getDb();
    const { email, channel } = req.validatedBody;
    const user = db.prepare('SELECT id, email, phone_encrypted, is_active FROM users WHERE email = ?').get(email);

    let delivery = { deliveredVia: 'none', channel };
    if (user && user.is_active) {
      const code = generateNumericOtp();
      const target = channel === 'email' ? user.email : decryptAtRest(user.phone_encrypted);
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

      db.prepare("UPDATE otp_codes SET used_at = datetime('now') WHERE user_id = ? AND purpose = 'password_reset' AND used_at IS NULL")
        .run(user.id);
      db.prepare(`
        INSERT INTO otp_codes (user_id, channel, target, purpose, code_hash, expires_at)
        VALUES (?, ?, ?, 'password_reset', ?, ?)
      `).run(user.id, channel, target, sha256(code), expiresAt);

      delivery = await safeDeliverOtp({ channel, target, code, purposeLabel: 'استعادة كلمة المرور' });
      logSecurityEvent({
        userId: user.id,
        eventType: 'PASSWORD_RESET_OTP_SENT',
        severity: 'INFO',
        req,
        details: `إرسال OTP استعادة كلمة المرور عبر (${channel}).`,
      });
    }

    return res.json({
      success: true,
      message: 'إذا كان الحساب مسجلاً فقد تم إرسال رمز الاستعادة.',
      data: delivery,
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/reset-password', validateBody(resetPasswordSchema), async (req, res, next) => {
  try {
    const { email, code, newPassword } = req.validatedBody;
    const strengthErr = validatePasswordStrength(newPassword);
    if (strengthErr) {
      return res.status(400).json({ success: false, error: strengthErr });
    }

    const db = getDb();
    const user = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (!user) {
      return res.status(400).json({ success: false, error: 'رمز الاستعادة غير صحيح أو منتهي الصلاحية.' });
    }

    const otpRow = db.prepare(`
      SELECT * FROM otp_codes
      WHERE user_id = ? AND purpose = 'password_reset' AND used_at IS NULL
      ORDER BY id DESC LIMIT 1
    `).get(user.id);

    if (!otpRow || new Date(otpRow.expires_at) <= new Date() || otpRow.code_hash !== sha256(code)) {
      return res.status(400).json({ success: false, error: 'رمز الاستعادة غير صحيح أو منتهي الصلاحية.' });
    }

    const newHash = await hashPassword(newPassword);
    db.prepare("UPDATE otp_codes SET used_at = datetime('now') WHERE id = ?").run(otpRow.id);
    db.prepare('UPDATE users SET password_hash = ?, failed_login_attempts = 0, locked_until = NULL WHERE id = ?')
      .run(newHash, user.id);
    db.prepare("UPDATE refresh_tokens SET revoked_at = datetime('now') WHERE user_id = ? AND revoked_at IS NULL")
      .run(user.id);

    logSecurityEvent({
      userId: user.id,
      eventType: 'PASSWORD_RESET_SUCCESS',
      severity: 'WARN',
      req,
      details: 'تمت إعادة تعيين كلمة المرور وإبطال الجلسات السابقة.',
    });

    return res.json({ success: true, message: 'تم تغيير كلمة المرور بنجاح.' });
  } catch (err) {
    return next(err);
  }
});

// Dual-role Provider Onboarding + KYC Submission
router.post('/provider-onboarding', requireAuth, validateBody(providerOnboardingSchema), (req, res) => {
  const db = getDb();
  const {
    enableProvider, specialty, bio, categoryIds, workMode, experienceYears,
    governorate, district, city, latitude, longitude, serviceRadiusKm,
    kycDocType, kycDocNumber, kycNotes, kycDocMediaId,
  } = req.validatedBody;
  const current = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);

  let verifiedMediaNote = '';
  if (kycDocMediaId) {
    const ownedMedia = db
      .prepare('SELECT id FROM media_files WHERE id = ? AND owner_id = ?')
      .get(kycDocMediaId, req.user.id);
    if (!ownedMedia) {
      return res.status(403).json({ success: false, error: 'مستند الهوية المرفق غير مصرح بربطه.' });
    }
    verifiedMediaNote = ` [docMediaId:${kycDocMediaId}]`;
  }

  const hasKyc = kycDocNumber.trim().length > 0 || Boolean(kycDocMediaId);
  const nextKycStatus = hasKyc ? 'pending' : current.kyc_status;
  const encryptedDoc = kycDocNumber.trim().length > 0
    ? encryptAtRest(kycDocNumber.trim())
    : current.kyc_doc_encrypted;

  const combinedNotes = `${kycNotes || current.kyc_notes || ''}${verifiedMediaNote}`.trim();

  db.prepare(`
    UPDATE users
    SET is_provider = ?, specialty = ?, bio = ?, work_mode = ?, experience_years = ?,
        governorate = ?, district = ?, city = ?,
        latitude = ?, longitude = ?, service_radius_km = ?,
        kyc_status = ?, kyc_doc_type = ?, kyc_doc_encrypted = ?, kyc_notes = ?, kyc_rejection_reason = ''
    WHERE id = ?
  `).run(
    enableProvider ? 1 : 0,
    specialty,
    bio || current.bio,
    workMode || current.work_mode || 'both',
    experienceYears ?? current.experience_years ?? 1,
    governorate || current.governorate,
    district || current.district,
    city || current.city,
    latitude ?? current.latitude,
    longitude ?? current.longitude,
    serviceRadiusKm,
    nextKycStatus,
    kycDocType || current.kyc_doc_type,
    encryptedDoc,
    combinedNotes,
    req.user.id
  );

  db.prepare('DELETE FROM provider_categories WHERE user_id = ?').run(req.user.id);
  const linkCat = db.prepare('INSERT OR IGNORE INTO provider_categories (user_id, category_id) VALUES (?, ?)');
  for (const cid of categoryIds) {
    linkCat.run(req.user.id, cid);
  }

  const activeSub = db.prepare("SELECT id FROM provider_subscriptions WHERE user_id = ? AND status = 'active'").get(req.user.id);
  if (!activeSub) {
    const freePlan = db.prepare("SELECT id FROM subscription_plans WHERE code = 'free'").get();
    if (freePlan) {
      db.prepare(`
        INSERT INTO provider_subscriptions (user_id, plan_id, status, payment_ref, starts_at, expires_at)
        VALUES (?, ?, 'active', 'FREE-AUTO', datetime('now'), datetime('now', '+30 days'))
      `).run(req.user.id, freePlan.id);
    }
  }

  if (hasKyc) {
    logSecurityEvent({
      userId: req.user.id,
      eventType: 'KYC_SUBMITTED',
      severity: 'INFO',
      req,
      details: `تم تقديم طلب توثيق الهوية (${kycDocType || 'doc'}) للمراجعة الإدارية.`,
    });
    const admins = db
      .prepare("SELECT DISTINCT id FROM users WHERE is_active = 1 AND (role = 'admin' OR id IN (SELECT user_id FROM user_roles))")
      .all();
    const adminIds = admins.map((a) => Number(a.id)).filter(Boolean);
    for (const adminId of adminIds) {
      createNotification({
        userId: adminId,
        title: 'طلب اعتماد مزود جديد (KYC)',
        body: `${current.full_name} (${specialty}) أرسل وثائق التوثيق وبانتظار المراجعة.`,
        type: 'kyc_submitted',
        referenceId: req.user.id,
      });
    }
    pushToUsers(adminIds, { type: 'admin_refresh', scope: 'onboarding', userId: req.user.id });
  }

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  return res.json({ success: true, data: toSafeUser(db, updated) });
});

router.post('/refresh', validateBody(refreshSchema), (req, res) => {
  try {
    const tokens = rotateRefreshToken(req.validatedBody.refreshToken);
    return res.json({
      success: true,
      data: { accessToken: tokens.accessToken, refreshToken: tokens.refreshToken },
    });
  } catch (err) {
    return res.status(401).json({ success: false, error: 'رمز التحديث غير صالح.' });
  }
});

router.post('/logout', requireAuth, (req, res) => {
  const refreshToken = typeof req.body?.refreshToken === 'string' ? req.body.refreshToken : null;
  revokeSessionTokens({ accessTokenPayload: req.tokenPayload, refreshToken, userId: req.user.id });
  logSecurityEvent({ userId: req.user.id, eventType: 'USER_LOGOUT', severity: 'INFO', req, details: 'تسجيل خروج وإبطال الجلسة.' });
  return res.json({ success: true, message: 'تم تسجيل الخروج بنجاح.' });
});

router.get('/me', requireAuth, (req, res) => {
  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  return res.json({ success: true, data: toSafeUser(db, user) });
});

router.put('/me', requireAuth, validateBody(updateProfileSchema), (req, res) => {
  const db = getDb();
  const current = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  const {
    fullName, phone, bio, specialty, workMode, experienceYears,
    country, governorate, district, city, latitude, longitude, serviceRadiusKm, preferredLang,
  } = req.validatedBody;

  db.prepare(`
    UPDATE users
    SET full_name = ?, phone_encrypted = ?, bio = ?, specialty = ?,
        work_mode = ?, experience_years = ?, country = ?,
        governorate = ?, district = ?, city = ?, latitude = ?, longitude = ?,
        service_radius_km = ?, preferred_lang = ?
    WHERE id = ?
  `).run(
    fullName ?? current.full_name,
    phone ? encryptAtRest(phone) : current.phone_encrypted,
    bio ?? current.bio,
    specialty ?? current.specialty,
    workMode ?? current.work_mode ?? 'both',
    experienceYears ?? current.experience_years ?? 1,
    country ?? current.country,
    governorate ?? current.governorate,
    district ?? current.district,
    city ?? current.city,
    latitude !== undefined ? latitude : current.latitude,
    longitude !== undefined ? longitude : current.longitude,
    serviceRadiusKm ?? current.service_radius_km,
    preferredLang ?? current.preferred_lang,
    req.user.id
  );

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  return res.json({ success: true, data: toSafeUser(db, updated) });
});

router.delete('/me', requireAuth, validateBody(z.object({
  password: z.string().min(1, 'يرجى إدخال كلمة المرور للتأكيد'),
  reason: z.string().trim().max(300).optional().default(''),
})), async (req, res) => {
  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!user) {
    return res.status(404).json({ success: false, error: 'الحساب غير موجود.' });
  }
  if (user.role === 'admin') {
    return res.status(403).json({
      success: false,
      error: 'لا يمكن حذف حساب الإدارة مباشرة من التطبيق.',
    });
  }

  const valid = await verifyPassword(req.validatedBody.password, user.password_hash);
  if (!valid) {
    return res.status(401).json({ success: false, error: 'كلمة المرور غير صحيحة.' });
  }

  const stamp = Date.now();
  db.prepare(`
    UPDATE users
    SET is_active = 0,
        is_provider = 0,
        is_verified = 0,
        blue_badge_status = 'none',
        full_name = 'مستخدم محذوف',
        email = ?,
        phone_encrypted = '',
        kyc_doc_encrypted = NULL,
        kyc_notes = 'deleted_by_owner',
        password_hash = 'DELETED',
        bio = ''
    WHERE id = ?
  `).run(`deleted_${user.id}_${stamp}@deleted.local`, user.id);

  db.prepare('DELETE FROM favorites WHERE user_id = ?').run(user.id);
  revokeSessionTokens(db, user.id, req.tokenPayload);
  logSecurityEvent({
    userId: user.id,
    eventType: 'USER_SELF_DELETED',
    severity: 'WARN',
    req,
    details: `حذف المستخدم حسابه نهائياً. السبب: ${req.validatedBody.reason || '-'}`,
  });

  return res.json({ success: true, message: 'تم حذف الحساب وإزالة البيانات الشخصية بنجاح.' });
});

module.exports = router;

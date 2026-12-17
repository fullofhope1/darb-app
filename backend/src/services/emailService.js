const nodemailer = require('nodemailer');
const crypto = require('node:crypto');
const env = require('../config/env');

let cachedTransporter = null;

function getTransporter() {
  if (cachedTransporter) return cachedTransporter;
  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
    cachedTransporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: process.env.SMTP_SECURE === 'true',
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });
    return cachedTransporter;
  }
  return null;
}

/**
 * Generates a cryptographically secure 6-digit numeric OTP.
 */
function generateNumericOtp() {
  return String(crypto.randomInt(100000, 1000000));
}

/**
 * Sends a verification or password-reset email via SMTP in production,
 * or logs safely in local development when SMTP credentials are not configured.
 */
async function sendOtpEmail({ to, subject, code, purposeLabel }) {
  const transporter = getTransporter();
  const html = `
    <div dir="rtl" style="font-family: Arial, sans-serif; padding: 20px; border: 1px solid #e5e7eb; border-radius: 12px;">
      <h2 style="color: #0E6B5E;">متجر تقديم الخدمات الآمن</h2>
      <p>رمز التحقق الخاص بـ (${purposeLabel}) هو:</p>
      <div style="font-size: 28px; font-weight: bold; letter-spacing: 6px; color: #111827; margin: 16px 0;">${code}</div>
      <p style="color: #6b7280; font-size: 13px;">ينتهي هذا الرمز خلال 10 دقائق. لا تشاركه مع أي شخص.</p>
    </div>
  `;

  if (transporter) {
    await transporter.sendMail({
      from: process.env.SMTP_FROM || process.env.SMTP_USER,
      to,
      subject,
      html,
    });
    return { deliveredVia: 'smtp' };
  }

  if (env.nodeEnv !== 'test') {
    console.log(`[DEV_EMAIL_OTP] To=${to} | Purpose=${purposeLabel} | Code=${code}`);
  }
  return { deliveredVia: 'dev_console', devOtpPreview: env.isProd ? undefined : code };
}

module.exports = {
  generateNumericOtp,
  sendOtpEmail,
};

const nodemailer = require('nodemailer');
const crypto = require('node:crypto');
const env = require('../config/env');

function createSmtpTransporter() {
  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
    return nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: process.env.SMTP_SECURE === 'true',
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });
  }
  return null;
}

function generateNumericOtp() {
  return String(crypto.randomInt(100000, 1000000));
}

/**
 * Delivers 6-digit OTP across Email (SMTP), SMS Gateway, or WhatsApp Cloud API.
 * Never returns the raw OTP to clients outside NODE_ENV=test.
 */
async function deliverOtp({ channel, target, code, purposeLabel }) {
  if (env.nodeEnv === 'test') {
    return { deliveredVia: 'test_mock', channel, testOtp: code };
  }

  if (channel === 'email') {
    const transporter = createSmtpTransporter();
    if (!transporter) {
      return {
        deliveredVia: 'not_configured',
        channel,
        error: 'يرجى تعبئة SMTP_USER وSMTP_PASS في ملف backend/.env لإرسال الرسائل إلى البريد الإلكتروني.',
      };
    }

    await transporter.sendMail({
      from: process.env.SMTP_FROM || process.env.SMTP_USER,
      to: target,
      subject: `DARB | درب - رمز التحقق (${purposeLabel})`,
      html: `
        <div dir="rtl" style="font-family: Cairo, Arial, sans-serif; padding: 20px; border: 1px solid #e5e7eb; border-radius: 12px;">
          <h2 style="color: #1B6B3E;">منصة درب | DARB</h2>
          <p>رمز التحقق الخاص بـ (${purposeLabel}):</p>
          <div style="font-size: 30px; font-weight: bold; letter-spacing: 6px; color: #111827; margin: 16px 0;">${code}</div>
          <p style="color: #6b7280; font-size: 13px;">هذا الرمز صالح لمدة 10 دقائق. لا تشاركه مع أي شخص.</p>
        </div>
      `,
    });
    return { deliveredVia: 'smtp', channel };
  }

  if (channel === 'sms') {
    if (!process.env.SMS_WEBHOOK_URL) {
      return {
        deliveredVia: 'not_configured',
        channel,
        error: 'بوابة SMS غير مهيأة في backend/.env بعد.',
      };
    }
    const res = await fetch(process.env.SMS_WEBHOOK_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(process.env.SMS_API_KEY ? { Authorization: `Bearer ${process.env.SMS_API_KEY}` } : {}),
      },
      body: JSON.stringify({ to: target, message: `DARB (${purposeLabel}) OTP: ${code}` }),
    });
    if (!res.ok) {
      return { deliveredVia: 'failed', channel, error: 'فشل الإرسال عبر بوابة SMS.' };
    }
    return { deliveredVia: 'sms_gateway', channel };
  }

  if (channel === 'whatsapp') {
    if (!process.env.WHATSAPP_API_TOKEN || !process.env.WHATSAPP_PHONE_NUMBER_ID) {
      return {
        deliveredVia: 'not_configured',
        channel,
        error: 'بوابة واتساب غير مهيأة في backend/.env بعد.',
      };
    }
    const base = process.env.WHATSAPP_API_URL || 'https://graph.facebook.com/v19.0';
    const res = await fetch(`${base}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.WHATSAPP_API_TOKEN}`,
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: target,
        type: 'text',
        text: { body: `منصة درب (DARB) - رمز التحقق (${purposeLabel}): ${code}` },
      }),
    });
    if (!res.ok) {
      return { deliveredVia: 'failed', channel, error: 'فشل الإرسال عبر WhatsApp Cloud API.' };
    }
    return { deliveredVia: 'whatsapp_cloud', channel };
  }

  return { deliveredVia: 'not_configured', channel };
}

module.exports = {
  generateNumericOtp,
  deliverOtp,
};

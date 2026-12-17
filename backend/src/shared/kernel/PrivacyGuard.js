/**
 * PrivacyGuard enforces platform trust & anti-bypass rules:
 * Before an offer/order is accepted, direct contact numbers & links in inquiry chat
 * are masked so both parties keep negotiations verifiable inside DARB.
 */
const PHONE_PATTERN = /(?:\+?\d[\d\s\-()]{6,15}\d|(?<!\d)7[0-9]\d{7}(?!\d))/g;
const LINK_PATTERN = /\b(?:https?:\/\/|wa\.me\/|t\.me\/|www\.)\S+/gi;
const EMAIL_PATTERN = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;

function maskPreAgreementText(text) {
  const input = String(text || '');
  const masked = input
    .replace(LINK_PATTERN, '[رابط محجوب قبل الاتفاق]')
    .replace(EMAIL_PATTERN, '[بريد محجوب قبل الاتفاق]')
    .replace(PHONE_PATTERN, '[رقم محجوب قبل تأكيد الاتفاق]');

  return {
    text: masked,
    wasRedacted: masked !== input,
  };
}

function maskPhoneNumber(phone) {
  const raw = String(phone || '').trim();
  if (raw.length <= 4) return '****';
  return `${'*'.repeat(Math.max(4, raw.length - 3))}${raw.slice(-3)}`;
}

module.exports = {
  maskPreAgreementText,
  maskPhoneNumber,
};

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { ValidationError } = require('../kernel/DomainError');

const UPLOAD_ROOT = path.resolve(__dirname, '../../../storage/uploads');
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

const MAGIC_SIGNATURES = [
  { mime: 'image/jpeg', ext: 'jpg', match: (buf) => buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff },
  {
    mime: 'image/png',
    ext: 'png',
    match: (buf) =>
      buf.length >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a,
  },
  {
    mime: 'image/webp',
    ext: 'webp',
    match: (buf) =>
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP',
  },
  {
    mime: 'application/pdf',
    ext: 'pdf',
    match: (buf) => buf.length >= 4 && buf.subarray(0, 4).toString('ascii') === '%PDF',
  },
];

function ensureUploadDir() {
  fs.mkdirSync(UPLOAD_ROOT, { recursive: true });
}

function detectAllowedFileType(buffer) {
  for (const sig of MAGIC_SIGNATURES) {
    if (sig.match(buffer)) {
      return { mime: sig.mime, ext: sig.ext };
    }
  }
  return null;
}

/**
 * Validates file buffer strictly via magic bytes & max byte cap, storing under a random UUID
 * outside any public web root.
 */
function saveBase64Upload({ base64Data, originalName = 'file' }) {
  const cleanB64 = String(base64Data || '').replace(/^data:[^;]+;base64,/, '').trim();
  if (!cleanB64) {
    throw new ValidationError('بيانات الملف المرفق مفقودة.', 'EMPTY_FILE');
  }
  const buffer = Buffer.from(cleanB64, 'base64');
  if (!buffer.length || buffer.length > MAX_UPLOAD_BYTES) {
    throw new ValidationError('حجم الملف يتجاوز الحد الأقصى المسموح (5 ميجابايت).', 'FILE_TOO_LARGE');
  }
  const detected = detectAllowedFileType(buffer);
  if (!detected) {
    throw new ValidationError(
      'صيغة الملف غير مدعومة أمنياً. المسموح فقط: PNG, JPEG, WEBP, PDF.',
      'INVALID_FILE_SIGNATURE'
    );
  }

  ensureUploadDir();
  const storageKey = `${crypto.randomUUID()}.${detected.ext}`;
  const fullPath = path.join(UPLOAD_ROOT, storageKey);
  fs.writeFileSync(fullPath, buffer);

  const safeName = String(originalName || `upload.${detected.ext}`)
    .replace(/[^\w.\-\u0600-\u06FF ]/g, '_')
    .slice(0, 100);

  return {
    storageKey,
    mimeType: detected.mime,
    sizeBytes: buffer.length,
    originalName: safeName,
  };
}

function readUploadBuffer(storageKey) {
  const safeKey = path.basename(String(storageKey || ''));
  const fullPath = path.resolve(UPLOAD_ROOT, safeKey);
  if (!fullPath.startsWith(UPLOAD_ROOT) || !fs.existsSync(fullPath)) {
    return null;
  }
  return fs.readFileSync(fullPath);
}

module.exports = {
  UPLOAD_ROOT,
  MAX_UPLOAD_BYTES,
  detectAllowedFileType,
  saveBase64Upload,
  readUploadBuffer,
};

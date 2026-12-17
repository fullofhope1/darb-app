const express = require('express');
const { z } = require('zod');
const { getDb } = require('../../../shared/infrastructure/db');
const { saveBase64Upload, readUploadBuffer } = require('../../../shared/infrastructure/fileStorage');
const { requireAuth } = require('../../../middleware/auth');
const { getUserPermissions } = require('../../../middleware/rbac');
const { validateBody } = require('../../../security/validation');
const { logSecurityEvent } = require('../../../security/auditLogger');

const router = express.Router();

const uploadSchema = z.object({
  purpose: z.enum([
    'kyc_doc',
    'portfolio',
    'receipt',
    'request_attachment',
    'delivery_file',
    'dispute_evidence',
  ]),
  originalName: z.string().trim().min(1).max(120),
  base64Data: z.string().min(10).max(8 * 1024 * 1024),
});

router.post('/upload', requireAuth, validateBody(uploadSchema), (req, res, next) => {
  try {
    const db = getDb();
    const { purpose, originalName, base64Data } = req.validatedBody;
    const saved = saveBase64Upload({ base64Data, originalName });
    const isPublic = purpose === 'portfolio' ? 1 : 0;

    const info = db
      .prepare(`
        INSERT INTO media_files (owner_id, purpose, original_name, mime_type, size_bytes, storage_key, is_public)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        req.user.id,
        purpose,
        saved.originalName,
        saved.mimeType,
        saved.sizeBytes,
        saved.storageKey,
        isPublic
      );

    return res.status(201).json({
      success: true,
      data: {
        id: Number(info.lastInsertRowid),
        purpose,
        originalName: saved.originalName,
        mimeType: saved.mimeType,
        sizeBytes: saved.sizeBytes,
        isPublic: Boolean(isPublic),
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/:id', requireAuth, (req, res) => {
  const db = getDb();
  const fileId = Number(req.params.id);
  const row = db.prepare('SELECT * FROM media_files WHERE id = ?').get(fileId);
  if (!row) {
    return res.status(404).json({ success: false, error: 'الملف غير موجود.' });
  }

  const isOwner = Number(row.owner_id) === Number(req.user.id);
  const perms = getUserPermissions(db, req.user.id);
  const isStaff = req.user.role === 'admin' || perms.length > 0;
  let isConversationParticipant = false;
  if (!row.is_public && !isOwner && !isStaff && ['request_attachment', 'delivery_file', 'dispute_evidence'].includes(row.purpose)) {
    const sharedMsg = db.prepare(`
      SELECT 1
      FROM conversation_messages cm
      JOIN conversations c ON c.id = cm.conversation_id
      WHERE cm.media_file_id = ?
        AND (c.client_id = ? OR c.provider_id = ?)
      LIMIT 1
    `).get(fileId, req.user.id, req.user.id);
    const sharedReqMsg = db.prepare(`
      SELECT 1
      FROM messages m
      JOIN service_requests sr ON sr.id = m.request_id
      WHERE m.media_file_id = ?
        AND (
          sr.requester_id = ?
          OR sr.assigned_provider_id = ?
          OR EXISTS (SELECT 1 FROM request_offers ro WHERE ro.request_id = sr.id AND ro.provider_id = ?)
        )
      LIMIT 1
    `).get(fileId, req.user.id, req.user.id, req.user.id);
    isConversationParticipant = Boolean(sharedMsg || sharedReqMsg);
  }

  if (!row.is_public && !isOwner && !isStaff && !isConversationParticipant) {
    logSecurityEvent({
      userId: req.user.id,
      eventType: 'MEDIA_IDOR_DENIED',
      severity: 'HIGH',
      req,
      details: `محاولة وصول غير مصرح بها للملف #${fileId}`,
    });
    return res.status(403).json({ success: false, error: 'غير مصرح لك بعرض هذا الملف الخاص.' });
  }

  const buf = readUploadBuffer(row.storage_key);
  if (!buf) {
    return res.status(404).json({ success: false, error: 'الملف مفقود على التخزين.' });
  }
  res.setHeader('Content-Type', row.mime_type);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.send(buf);
});

module.exports = router;

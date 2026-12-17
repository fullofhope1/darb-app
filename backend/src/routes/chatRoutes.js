const express = require('express');
const { z } = require('zod');
const { getDb } = require('../db/database');
const { encryptAtRest, decryptAtRest } = require('../security/crypto');
const { requireAuth } = require('../middleware/auth');
const { validateBody } = require('../security/validation');
const { logSecurityEvent } = require('../security/auditLogger');
const { createNotification } = require('../services/notificationService');
const { pushToUser } = require('../realtime/realtimeHub');

const router = express.Router();

const messageSchema = z.object({
  msgType: z.enum(['text', 'location', 'file', 'image']).optional().default('text'),
  content: z.string().trim().min(1, 'لا يمكن إرسال رسالة فارغة').max(1000),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  mediaFileId: z.number().int().positive().nullable().optional(),
});

function loadAuthorizedRequest(req, res, requestId) {
  const db = getDb();
  const row = db.prepare('SELECT * FROM service_requests WHERE id = ?').get(requestId);
  if (!row) {
    res.status(404).json({ success: false, error: 'الطلب غير موجود.' });
    return null;
  }

  const isOfferingProvider = Boolean(
    db.prepare('SELECT 1 FROM request_offers WHERE request_id = ? AND provider_id = ?')
      .get(requestId, req.user.id)
  );

  const allowed =
    req.user.role === 'admin' ||
    Number(row.requester_id) === Number(req.user.id) ||
    Number(row.assigned_provider_id) === Number(req.user.id) ||
    isOfferingProvider;

  if (!allowed) {
    logSecurityEvent({
      userId: req.user.id,
      eventType: 'IDOR_BOLA_CHAT_ATTEMPT',
      severity: 'HIGH',
      req,
      details: `محاولة وصول غير مصرح به لمحادثة الطلب #${requestId}.`,
    });
    res.status(403).json({ success: false, error: 'غير مصرح لك بالوصول إلى هذه المحادثة.' });
    return null;
  }
  return row;
}

router.get('/:requestId/messages', requireAuth, (req, res) => {
  const requestId = Number(req.params.requestId);
  const request = loadAuthorizedRequest(req, res, requestId);
  if (!request) return;

  const db = getDb();
  const rows = db.prepare(`
    SELECT m.id, m.request_id AS requestId, m.sender_id AS senderId, m.msg_type AS msgType,
           m.content_encrypted, m.latitude, m.longitude, m.media_file_id AS mediaFileId,
           m.created_at AS createdAt, u.full_name AS senderName
    FROM messages m
    JOIN users u ON u.id = m.sender_id
    WHERE m.request_id = ?
    ORDER BY m.id ASC
  `).all(requestId);

  const messages = rows.map((row) => ({
    id: row.id,
    requestId: row.requestId,
    senderId: row.senderId,
    senderName: row.senderName,
    msgType: row.msgType,
    content: decryptAtRest(row.content_encrypted),
    latitude: row.latitude ?? null,
    longitude: row.longitude ?? null,
    mediaFileId: row.mediaFileId ?? null,
    createdAt: row.createdAt,
  }));

  return res.json({ success: true, data: messages });
});

router.post('/:requestId/messages', requireAuth, validateBody(messageSchema), (req, res) => {
  const requestId = Number(req.params.requestId);
  const request = loadAuthorizedRequest(req, res, requestId);
  if (!request) return;

  const db = getDb();
  const { msgType, content, latitude, longitude, mediaFileId } = req.validatedBody;
  if (mediaFileId) {
    const owned = db.prepare('SELECT id FROM media_files WHERE id = ? AND owner_id = ?').get(mediaFileId, req.user.id);
    if (!owned) {
      return res.status(403).json({ success: false, error: 'الملف المرفق غير مصرح به.' });
    }
  }
  const encrypted = encryptAtRest(content);

  const result = db.prepare(`
    INSERT INTO messages (request_id, sender_id, msg_type, content_encrypted, latitude, longitude, media_file_id)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(requestId, req.user.id, msgType, encrypted, latitude ?? null, longitude ?? null, mediaFileId ?? null);

  const recipientId =
    Number(req.user.id) === Number(request.requester_id)
      ? request.assigned_provider_id
      : request.requester_id;

  const created = db.prepare(`
    SELECT m.id, m.request_id AS requestId, m.sender_id AS senderId, m.msg_type AS msgType,
           m.latitude, m.longitude, m.media_file_id AS mediaFileId,
           m.created_at AS createdAt, u.full_name AS senderName
    FROM messages m
    JOIN users u ON u.id = m.sender_id
    WHERE m.id = ?
  `).get(result.lastInsertRowid);

  const payloadMessage = { ...created, content };

  if (recipientId) {
    createNotification({
      userId: recipientId,
      title: 'رسالة جديدة',
      body: `لديك رسالة جديدة في الطلب: ${request.title}`,
      type: 'chat_message',
      referenceId: requestId,
    });
    pushToUser(recipientId, {
      type: 'chat_message',
      requestId,
      message: payloadMessage,
    });
  }

  return res.status(201).json({
    success: true,
    data: payloadMessage,
  });
});

module.exports = router;

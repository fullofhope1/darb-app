const express = require('express');
const { z } = require('zod');
const { getDb } = require('../../../shared/infrastructure/db');
const { encryptAtRest, decryptAtRest } = require('../../../security/crypto');
const { maskPreAgreementText } = require('../../../shared/kernel/PrivacyGuard');
const { GeoPoint } = require('../../../shared/kernel/GeoPoint');
const { requireAuth } = require('../../../middleware/auth');
const { validateBody } = require('../../../security/validation');
const { logSecurityEvent } = require('../../../security/auditLogger');
const { assertProviderCanAct } = require('../../monetization/domain/LifecyclePolicy');
const { createNotification } = require('../../../services/notificationService');
const { pushToUser } = require('../../../realtime/realtimeHub');

const router = express.Router();

const inquirySchema = z.object({
  providerId: z.number().int().positive(),
  serviceId: z.number().int().positive().optional().nullable(),
  message: z.string().trim().min(2).max(1000),
});

const sendMsgSchema = z.object({
  content: z.string().trim().min(1).max(1000),
  msgType: z.enum(['text', 'location', 'file', 'image']).optional().default('text'),
  latitude: z.number().min(-90).max(90).optional().nullable(),
  longitude: z.number().min(-180).max(180).optional().nullable(),
  mediaFileId: z.number().int().positive().optional().nullable(),
});

function isBlockedBetween(db, userA, userB) {
  const row = db
    .prepare(
      'SELECT 1 FROM user_blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)'
    )
    .get(userA, userB, userB, userA);
  return Boolean(row);
}

// Path A: Customer opens Inquiry Chat directly from a Provider Profile or Service
router.post('/inquiry', requireAuth, validateBody(inquirySchema), (req, res, next) => {
  try {
    const db = getDb();
    const { providerId, serviceId, message } = req.validatedBody;
    if (providerId === Number(req.user.id)) {
      return res.status(400).json({ success: false, error: 'لا يمكنك فتح محادثة مع نفسك.' });
    }

    const provider = db
      .prepare('SELECT * FROM users WHERE id = ? AND is_provider = 1 AND is_active = 1')
      .get(providerId);
    if (!provider) {
      return res.status(404).json({ success: false, error: 'مقدم الخدمة غير موجود.' });
    }
    if (isBlockedBetween(db, req.user.id, providerId)) {
      return res.status(403).json({ success: false, error: 'المحادثة غير متاحة بسبب وجود حظر بين الطرفين.' });
    }

    // Provider must be approved (and subscribed in Phase 3) to receive/engage in new inquiry work
    assertProviderCanAct(db, provider, { action: 'reply_new_inquiry' });

    let conv = db
      .prepare(`
        SELECT * FROM conversations
        WHERE context_type = 'inquiry' AND client_id = ? AND provider_id = ?
          AND COALESCE(service_id, 0) = COALESCE(?, 0)
        ORDER BY id DESC LIMIT 1
      `)
      .get(req.user.id, providerId, serviceId || null);

    if (!conv) {
      const info = db
        .prepare(`
          INSERT INTO conversations (context_type, service_id, client_id, provider_id, is_agreed)
          VALUES ('inquiry', ?, ?, ?, 0)
        `)
        .run(serviceId || null, req.user.id, providerId);
      conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(info.lastInsertRowid);
    }

    const clean = conv.is_agreed ? { text: message, wasRedacted: false } : maskPreAgreementText(message);
    const msgInfo = db
      .prepare(`
        INSERT INTO conversation_messages (conversation_id, sender_id, msg_type, content_encrypted)
        VALUES (?, ?, 'text', ?)
      `)
      .run(conv.id, req.user.id, encryptAtRest(clean.text));

    createNotification({
      userId: providerId,
      title: 'استفسار جديد على ملفك الشخصي',
      body: `${req.user.full_name}: ${clean.text.slice(0, 70)}`,
      type: 'inquiry_chat',
      referenceId: conv.id,
    });
    pushToUser(providerId, {
      type: 'chat_message',
      conversationId: conv.id,
      message: {
        id: Number(msgInfo.lastInsertRowid),
        conversationId: conv.id,
        senderId: req.user.id,
        senderName: req.user.full_name,
        msgType: 'text',
        content: clean.text,
      },
    });

    return res.status(201).json({
      success: true,
      data: {
        conversationId: conv.id,
        messageId: Number(msgInfo.lastInsertRowid),
        content: clean.text,
        wasRedacted: clean.wasRedacted,
      },
    });
  } catch (err) {
    return next(err);
  }
});

// Unified Conversations List (Both Path A Inquiries and Path B Requests)
router.get('/all', requireAuth, (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(`
      SELECT c.id, c.context_type AS contextType, c.request_id AS requestId, c.service_id AS serviceId,
             c.is_agreed AS isAgreed, c.client_id AS clientId, c.provider_id AS providerId,
             cu.full_name AS clientName, pu.full_name AS providerName,
             s.title AS serviceTitle, sr.title AS requestTitle,
             (SELECT COUNT(*) FROM conversation_messages cm WHERE cm.conversation_id = c.id) AS messageCount
      FROM conversations c
      JOIN users cu ON cu.id = c.client_id
      JOIN users pu ON pu.id = c.provider_id
      LEFT JOIN services s ON s.id = c.service_id
      LEFT JOIN service_requests sr ON sr.id = c.request_id
      WHERE c.client_id = ? OR c.provider_id = ?
      ORDER BY c.id DESC
    `)
    .all(req.user.id, req.user.id)
    .map((r) => ({ ...r, isAgreed: Boolean(r.isAgreed) }));

  return res.json({ success: true, data: rows });
});

router.get('/:id/messages', requireAuth, (req, res) => {
  const db = getDb();
  const convId = Number(req.params.id);
  const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(convId);
  if (!conv) return res.status(404).json({ success: false, error: 'المحادثة غير موجودة.' });

  if (
    req.user.role !== 'admin' &&
    Number(conv.client_id) !== Number(req.user.id) &&
    Number(conv.provider_id) !== Number(req.user.id)
  ) {
    logSecurityEvent({
      userId: req.user.id,
      eventType: 'CHAT_IDOR_DENIED',
      severity: 'CRITICAL',
      req,
      details: `محاولة قراءة محادثة #${convId} لا تخص المستخدم`,
    });
    return res.status(403).json({ success: false, error: 'غير مصرح بقراءة هذه المحادثة.' });
  }

  const msgs = db
    .prepare(`
      SELECT m.id, m.conversation_id AS conversationId, m.sender_id AS senderId, m.msg_type AS msgType,
             m.content_encrypted, m.latitude, m.longitude, m.media_file_id AS mediaFileId,
             m.created_at AS createdAt, u.full_name AS senderName
      FROM conversation_messages m
      JOIN users u ON u.id = m.sender_id
      WHERE m.conversation_id = ?
      ORDER BY m.id ASC
    `)
    .all(convId)
    .map((m) => ({
      id: m.id,
      conversationId: m.conversationId,
      senderId: m.senderId,
      senderName: m.senderName,
      msgType: m.msgType,
      content: decryptAtRest(m.content_encrypted),
      latitude: m.latitude,
      longitude: m.longitude,
      mediaFileId: m.mediaFileId,
      createdAt: m.createdAt,
    }));

  return res.json({ success: true, data: msgs });
});

router.post('/:id/messages', requireAuth, validateBody(sendMsgSchema), (req, res, next) => {
  try {
    const db = getDb();
    const convId = Number(req.params.id);
    const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(convId);
    if (!conv) return res.status(404).json({ success: false, error: 'المحادثة غير موجودة.' });

    const isClient = Number(conv.client_id) === Number(req.user.id);
    const isProvider = Number(conv.provider_id) === Number(req.user.id);
    if (!isClient && !isProvider && req.user.role !== 'admin') {
      return res.status(403).json({ success: false, error: 'غير مصرح بإرسال رسائل في هذه المحادثة.' });
    }
    if (isBlockedBetween(db, conv.client_id, conv.provider_id)) {
      return res.status(403).json({ success: false, error: 'تم حظر التواصل بين الطرفين.' });
    }

    // If a provider replies inside an un-agreed inquiry in Phase 3 without an active subscription -> enforce policy!
    if (isProvider && !conv.is_agreed) {
      assertProviderCanAct(db, req.user, { action: 'reply_new_inquiry', isAlreadyAssignedToJob: false });
    }

    const { content, msgType, latitude, longitude, mediaFileId } = req.validatedBody;
    if (msgType === 'location' && !GeoPoint.fromNullable(latitude, longitude)) {
      return res.status(400).json({ success: false, error: 'إحداثيات الموقع غير صالحة.' });
    }

    // Never allow exact location pin or file attachments before agreement
    if ((msgType === 'location' || msgType === 'file' || msgType === 'image') && !conv.is_agreed) {
      return res.status(403).json({
        success: false,
        error: 'مشاركة الإحداثيات والملفات متاحة فقط بعد تأكيد الاتفاق وقبول العرض.',
      });
    }

    if (mediaFileId) {
      const owned = db.prepare('SELECT id FROM media_files WHERE id = ? AND owner_id = ?').get(mediaFileId, req.user.id);
      if (!owned) {
        return res.status(403).json({ success: false, error: 'الملف المرفق غير مصرح به.' });
      }
    }

    const processed = conv.is_agreed ? { text: content, wasRedacted: false } : maskPreAgreementText(content);
    const info = db
      .prepare(`
        INSERT INTO conversation_messages (conversation_id, sender_id, msg_type, content_encrypted, latitude, longitude, media_file_id)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        convId,
        req.user.id,
        msgType,
        encryptAtRest(processed.text),
        latitude ?? null,
        longitude ?? null,
        mediaFileId || null
      );

    const recipientId = isClient ? conv.provider_id : conv.client_id;
    const msgPayload = {
      id: Number(info.lastInsertRowid),
      conversationId: convId,
      senderId: req.user.id,
      senderName: req.user.full_name,
      msgType,
      content: processed.text,
      latitude: latitude ?? null,
      longitude: longitude ?? null,
      mediaFileId: mediaFileId ?? null,
      wasRedacted: processed.wasRedacted,
      createdAt: new Date().toISOString(),
    };

    createNotification({
      userId: recipientId,
      title: 'رسالة جديدة في المحادثة',
      body: `${req.user.full_name}: ${processed.text.slice(0, 70)}`,
      type: 'conversation_message',
      referenceId: convId,
    });
    pushToUser(recipientId, {
      type: 'chat_message',
      conversationId: convId,
      message: msgPayload,
    });

    return res.status(201).json({
      success: true,
      data: msgPayload,
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/users/:id/block', requireAuth, (req, res) => {
  const db = getDb();
  const targetId = Number(req.params.id);
  if (targetId === Number(req.user.id)) {
    return res.status(400).json({ success: false, error: 'لا يمكنك حظر نفسك.' });
  }
  const reason = String(req.body?.reason || '').trim().slice(0, 200);
  db.prepare('INSERT OR IGNORE INTO user_blocks (blocker_id, blocked_id, reason) VALUES (?, ?, ?)').run(
    req.user.id,
    targetId,
    reason
  );
  return res.status(201).json({ success: true, message: 'تم حظر المستخدم بنجاح.' });
});

router.delete('/users/:id/block', requireAuth, (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM user_blocks WHERE blocker_id = ? AND blocked_id = ?').run(
    req.user.id,
    Number(req.params.id)
  );
  return res.json({ success: true, message: 'تم فك الحظر.' });
});

module.exports = router;

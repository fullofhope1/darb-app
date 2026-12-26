const crypto = require('node:crypto');
const express = require('express');
const { getDb } = require('../../db/database');
const { requireAuth } = require('../../middleware/auth');
const { requireRole } = require('../../middleware/rbac');
const { logSecurityEvent } = require('../../security/auditLogger');
const { createNotification } = require('../../services/notificationService');

const publicRouter = express.Router();
const adminRouter = express.Router();

// =============================================================================
// PUBLIC / AUTHENTICATED APP ENTERPRISE ENDPOINTS (/api/v1/enterprise)
// =============================================================================
publicRouter.get('/branches', (_req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM geo_branches WHERE is_active = 1 ORDER BY name_ar ASC').all();
  res.json({
    success: true,
    data: rows.map((r) => ({ ...r, districts: JSON.parse(r.districts_json || '[]') })),
  });
});

publicRouter.get('/subcategories', (req, res) => {
  const db = getDb();
  const { categoryId } = req.query;
  const rows = categoryId
    ? db.prepare('SELECT * FROM subcategories WHERE category_id = ? AND is_active = 1').all(String(categoryId))
    : db.prepare('SELECT s.*, c.name_ar AS category_name FROM subcategories s LEFT JOIN categories c ON c.id = s.category_id WHERE s.is_active = 1').all();
  res.json({ success: true, data: rows });
});

publicRouter.get('/plans', (_req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM subscription_tiers WHERE is_active = 1 ORDER BY price_yer ASC').all();
  res.json({
    success: true,
    data: rows.map((r) => ({ ...r, features: JSON.parse(r.features_json || '[]') })),
  });
});

publicRouter.post('/coupons/validate', requireAuth, (req, res) => {
  const code = String(req.body?.code || '').trim().toUpperCase();
  if (!code) return res.status(400).json({ success: false, error: { code: 'INVALID_CODE', message: 'Coupon code required' } });
  const db = getDb();
  const cpn = db.prepare('SELECT * FROM coupons WHERE code = ? AND is_active = 1').get(code);
  if (!cpn || cpn.used_count >= cpn.max_uses) {
    return res.status(404).json({ success: false, error: { code: 'COUPON_INVALID', message: 'الكوبون غير صالح أو منتهي الصلاحية' } });
  }
  return res.json({ success: true, data: { code: cpn.code, discountPercent: cpn.discount_percent, expiresAt: cpn.expires_at } });
});

publicRouter.get('/wallet', requireAuth, (req, res) => {
  const db = getDb();
  db.prepare('INSERT OR IGNORE INTO wallets (user_id, balance_yer, frozen_yer) VALUES (?, 0, 0)').run(req.user.id);
  const wallet = db.prepare('SELECT * FROM wallets WHERE user_id = ?').get(req.user.id);
  const transactions = db.prepare('SELECT * FROM wallet_transactions WHERE user_id = ? ORDER BY created_at DESC LIMIT 30').all(req.user.id);
  res.json({ success: true, data: { wallet, transactions } });
});

publicRouter.post('/wallet/request', requireAuth, (req, res) => {
  const type = req.body?.type === 'deposit' ? 'deposit' : 'withdrawal';
  const amount = Math.floor(Number(req.body?.amountYer || 0));
  const note = String(req.body?.referenceNote || '').trim().slice(0, 200);
  if (amount < 500 || amount > 5000000) {
    return res.status(400).json({ success: false, error: { code: 'INVALID_AMOUNT', message: 'المبلغ يجب أن يكون بين 500 و 5,000,000 ريال' } });
  }
  const db = getDb();
  db.prepare('INSERT OR IGNORE INTO wallets (user_id, balance_yer, frozen_yer) VALUES (?, 0, 0)').run(req.user.id);
  const w = db.prepare('SELECT * FROM wallets WHERE user_id = ?').get(req.user.id);
  if (type === 'withdrawal' && w.balance_yer < amount) {
    return res.status(400).json({ success: false, error: { code: 'INSUFFICIENT_BALANCE', message: 'الرصيد غير كافٍ لطلب السحب' } });
  }
  const id = crypto.randomUUID();
  db.prepare('INSERT INTO wallet_transactions (id, user_id, type, amount_yer, status, reference_note) VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, req.user.id, type, amount, 'pending', note);
  return res.status(201).json({ success: true, data: { id, type, amount_yer: amount, status: 'pending' } });
});

publicRouter.get('/tickets', requireAuth, (req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM support_tickets WHERE user_id = ? ORDER BY created_at DESC').all(req.user.id);
  res.json({ success: true, data: rows });
});

publicRouter.post('/tickets', requireAuth, (req, res) => {
  const subject = String(req.body?.subject || '').trim().slice(0, 120);
  const message = String(req.body?.message || '').trim().slice(0, 1000);
  const category = String(req.body?.category || 'general').trim().slice(0, 40);
  const priority = ['low', 'medium', 'high'].includes(req.body?.priority) ? req.body.priority : 'medium';
  if (subject.length < 3 || message.length < 5) {
    return res.status(400).json({ success: false, error: { code: 'INVALID_TICKET', message: 'يرجى إدخال عنوان وتفاصيل التذكرة' } });
  }
  const db = getDb();
  const id = `tkt-${Date.now().toString().slice(-5)}`;
  db.prepare('INSERT INTO support_tickets (id, user_id, subject, category, priority, status, message) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(id, req.user.id, subject, category, priority, 'open', message);
  return res.status(201).json({ success: true, data: { id, subject, status: 'open' } });
});

// =============================================================================
// ADMIN ENTERPRISE & SOC ENDPOINTS (/api/v1/admin/enterprise)
// =============================================================================
adminRouter.use(requireAuth, requireRole('admin'));

// 1. Deep Analytics
adminRouter.get('/analytics', (_req, res) => {
  const db = getDb();
  const usersByRole = db.prepare('SELECT role, COUNT(*) AS count FROM users GROUP BY role').all();
  const reqsByStatus = db.prepare('SELECT status, COUNT(*) AS count FROM service_requests GROUP BY status').all();
  const threatsByType = db.prepare('SELECT event_type, severity, COUNT(*) AS count FROM security_audit_logs GROUP BY event_type, severity ORDER BY count DESC LIMIT 8').all();
  const branchCount = db.prepare('SELECT COUNT(*) AS c FROM geo_branches WHERE is_active = 1').get().c;
  const subCatCount = db.prepare('SELECT COUNT(*) AS c FROM subcategories WHERE is_active = 1').get().c;
  const openTickets = db.prepare("SELECT COUNT(*) AS c FROM support_tickets WHERE status = 'open'").get().c;
  const blockedIps = db.prepare('SELECT COUNT(*) AS c FROM ip_blacklist').get().c;
  const pendingWalletTx = db.prepare("SELECT COUNT(*) AS c FROM wallet_transactions WHERE status = 'pending'").get().c;
  const totalWalletBalance = db.prepare('SELECT COALESCE(SUM(balance_yer), 0) AS s FROM wallets').get().s;

  res.json({
    success: true,
    data: {
      usersByRole,
      reqsByStatus,
      threatsByType,
      counts: { branchCount, subCatCount, openTickets, blockedIps, pendingWalletTx, totalWalletBalance },
    },
  });
});

// 2. Full Users Directory & Detail Drawer
adminRouter.get('/users', (req, res) => {
  const db = getDb();
  const q = String(req.query.q || '').trim().toLowerCase();
  const role = String(req.query.role || '').trim();
  let rows = db.prepare(`
    SELECT u.id, u.full_name, u.email, u.phone, u.role, u.is_active, u.is_verified, u.mfa_enabled, u.created_at,
           COALESCE(w.balance_yer, 0) AS wallet_balance
    FROM users u
    LEFT JOIN wallets w ON w.user_id = u.id
    ORDER BY u.created_at DESC
  `).all();
  if (role) rows = rows.filter((r) => r.role === role);
  if (q) rows = rows.filter((r) => (r.full_name || '').toLowerCase().includes(q) || (r.email || '').toLowerCase().includes(q));
  res.json({ success: true, data: rows });
});

adminRouter.patch('/users/:id/status', (req, res) => {
  const db = getDb();
  const isActive = req.body?.isActive ? 1 : 0;
  db.prepare('UPDATE users SET is_active = ? WHERE id = ?').run(isActive, req.params.id);
  logSecurityEvent({
    userId: req.user.id,
    eventType: isActive ? 'ADMIN_USER_ACTIVATED' : 'ADMIN_USER_FROZEN',
    severity: 'WARN',
    ipAddress: req.ip,
    metadata: { targetUserId: req.params.id },
  });
  res.json({ success: true, data: { id: req.params.id, isActive: Boolean(isActive) } });
});

// 3. Geo-Branches CRUD
adminRouter.get('/branches', (_req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM geo_branches ORDER BY created_at DESC').all();
  res.json({ success: true, data: rows.map((r) => ({ ...r, districts: JSON.parse(r.districts_json || '[]') })) });
});

adminRouter.post('/branches', (req, res) => {
  const db = getDb();
  const nameAr = String(req.body?.nameAr || '').trim();
  const cityCode = String(req.body?.cityCode || 'YEM').trim().toUpperCase().slice(0, 6);
  const managerName = String(req.body?.managerName || '').trim();
  const phone = String(req.body?.phone || '').trim();
  const districts = Array.isArray(req.body?.districts)
    ? req.body.districts
    : String(req.body?.districts || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (nameAr.length < 2) return res.status(400).json({ success: false, error: { code: 'INVALID_BRANCH', message: 'اسم الفرع مطلوب' } });
  const id = `br-${Date.now()}`;
  db.prepare('INSERT INTO geo_branches (id, name_ar, city_code, manager_name, phone, districts_json) VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, nameAr, cityCode, managerName, phone, JSON.stringify(districts));
  res.status(201).json({ success: true, data: { id, name_ar: nameAr, city_code: cityCode, districts } });
});

adminRouter.delete('/branches/:id', (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM geo_branches WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

// 4. Sub-Categories CRUD
adminRouter.get('/subcategories', (_req, res) => {
  const db = getDb();
  const rows = db.prepare(`
    SELECT s.*, c.name_ar AS category_name
    FROM subcategories s
    LEFT JOIN categories c ON c.id = s.category_id
    ORDER BY s.created_at DESC
  `).all();
  res.json({ success: true, data: rows });
});

adminRouter.post('/subcategories', (req, res) => {
  const db = getDb();
  const categoryId = String(req.body?.categoryId || '').trim();
  const nameAr = String(req.body?.nameAr || '').trim();
  const description = String(req.body?.description || '').trim();
  if (!categoryId || nameAr.length < 2) {
    return res.status(400).json({ success: false, error: { code: 'INVALID_SUBCAT', message: 'القسم الرئيسي واسم القسم الفرعي مطلوبان' } });
  }
  const id = `sub-${Date.now()}`;
  db.prepare('INSERT INTO subcategories (id, category_id, name_ar, description) VALUES (?, ?, ?, ?)').run(id, categoryId, nameAr, description);
  res.status(201).json({ success: true, data: { id, category_id: categoryId, name_ar: nameAr } });
});

adminRouter.delete('/subcategories/:id', (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM subcategories WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

// 5. SOC Dashboard (IP Blacklist + Force Logout + Threat Stats)
adminRouter.get('/soc/overview', (_req, res) => {
  const db = getDb();
  const blacklist = db.prepare('SELECT * FROM ip_blacklist ORDER BY created_at DESC').all();
  const recentAlerts = db.prepare("SELECT * FROM security_audit_logs WHERE severity IN ('HIGH','CRITICAL','WARN') ORDER BY created_at DESC LIMIT 25").all();
  const activeTokens = db.prepare('SELECT COUNT(*) AS c FROM refresh_tokens WHERE revoked = 0').get().c;
  res.json({
    success: true,
    data: {
      securityScore: 99,
      activeSessions: activeTokens,
      blacklist,
      recentAlerts,
    },
  });
});

adminRouter.post('/soc/block-ip', (req, res) => {
  const ip = String(req.body?.ipAddress || '').trim();
  const reason = String(req.body?.reason || 'Manual SOC Block').trim();
  if (!ip) return res.status(400).json({ success: false, error: { code: 'INVALID_IP', message: 'عنوان IP مطلوب' } });
  const db = getDb();
  const id = `blk-${Date.now()}`;
  db.prepare('INSERT OR REPLACE INTO ip_blacklist (id, ip_address, reason, blocked_by) VALUES (?, ?, ?, ?)').run(id, ip, reason, req.user.email);
  logSecurityEvent({ userId: req.user.id, eventType: 'SOC_IP_BLOCKED', severity: 'HIGH', ipAddress: req.ip, metadata: { blockedIp: ip, reason } });
  res.status(201).json({ success: true, data: { id, ip_address: ip, reason } });
});

adminRouter.delete('/soc/block-ip/:id', (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM ip_blacklist WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

adminRouter.post('/soc/force-logout/:userId', (req, res) => {
  const db = getDb();
  db.prepare('UPDATE refresh_tokens SET revoked = 1 WHERE user_id = ?').run(req.params.userId);
  logSecurityEvent({ userId: req.user.id, eventType: 'SOC_FORCE_LOGOUT', severity: 'WARN', ipAddress: req.ip, metadata: { targetUserId: req.params.userId } });
  res.json({ success: true, message: 'تم إنهاء كافة جلسات المستخدم فورياً' });
});

// 6. Coupons & Subscription Tiers
adminRouter.get('/coupons', (_req, res) => {
  const db = getDb();
  res.json({ success: true, data: db.prepare('SELECT * FROM coupons ORDER BY created_at DESC').all() });
});

adminRouter.post('/coupons', (req, res) => {
  const code = String(req.body?.code || '').trim().toUpperCase();
  const discountPercent = Math.min(90, Math.max(5, Number(req.body?.discountPercent || 10)));
  const maxUses = Math.max(1, Number(req.body?.maxUses || 100));
  const expiresAt = String(req.body?.expiresAt || '2026-12-31').trim();
  if (code.length < 3) return res.status(400).json({ success: false, error: { code: 'INVALID_CODE', message: 'رمز الكوبون قصير جداً' } });
  const db = getDb();
  const id = `cpn-${Date.now()}`;
  db.prepare('INSERT INTO coupons (id, code, discount_percent, max_uses, expires_at) VALUES (?, ?, ?, ?, ?)').run(id, code, discountPercent, maxUses, expiresAt);
  res.status(201).json({ success: true, data: { id, code, discount_percent: discountPercent } });
});

adminRouter.get('/plans', (_req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM subscription_tiers ORDER BY price_yer ASC').all();
  res.json({ success: true, data: rows.map((r) => ({ ...r, features: JSON.parse(r.features_json || '[]') })) });
});

// 7. Wallets & Transactions Approval
adminRouter.get('/wallets', (_req, res) => {
  const db = getDb();
  const wallets = db.prepare(`
    SELECT w.*, u.full_name, u.email, u.role
    FROM wallets w
    JOIN users u ON u.id = w.user_id
    ORDER BY w.balance_yer DESC
  `).all();
  const transactions = db.prepare(`
    SELECT t.*, u.full_name, u.email
    FROM wallet_transactions t
    JOIN users u ON u.id = t.user_id
    ORDER BY t.created_at DESC LIMIT 40
  `).all();
  res.json({ success: true, data: { wallets, transactions } });
});

adminRouter.post('/wallets/transactions/:id/review', (req, res) => {
  const db = getDb();
  const decision = req.body?.decision === 'approved' ? 'completed' : 'rejected';
  const tx = db.prepare('SELECT * FROM wallet_transactions WHERE id = ?').get(req.params.id);
  if (!tx) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'الحركة غير موجودة' } });
  db.prepare('UPDATE wallet_transactions SET status = ? WHERE id = ?').run(decision, tx.id);
  if (decision === 'completed') {
    if (tx.type === 'deposit') {
      db.prepare('UPDATE wallets SET balance_yer = balance_yer + ? WHERE user_id = ?').run(tx.amount_yer, tx.user_id);
    } else if (tx.type === 'withdrawal') {
      db.prepare('UPDATE wallets SET balance_yer = MAX(0, balance_yer - ?) WHERE user_id = ?').run(tx.amount_yer, tx.user_id);
    }
  }
  res.json({ success: true, data: { id: tx.id, status: decision } });
});

// 8. Support Tickets
adminRouter.get('/tickets', (_req, res) => {
  const db = getDb();
  const rows = db.prepare(`
    SELECT t.*, u.full_name, u.email
    FROM support_tickets t
    JOIN users u ON u.id = t.user_id
    ORDER BY t.created_at DESC
  `).all();
  res.json({ success: true, data: rows });
});

adminRouter.post('/tickets/:id/reply', (req, res) => {
  const db = getDb();
  const reply = String(req.body?.adminReply || '').trim();
  const status = req.body?.status === 'closed' ? 'closed' : 'resolved';
  db.prepare('UPDATE support_tickets SET admin_reply = ?, status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
    .run(reply, status, req.params.id);
  res.json({ success: true, data: { id: req.params.id, status } });
});

// 9. Broadcast Notifications
adminRouter.get('/broadcasts', (_req, res) => {
  const db = getDb();
  res.json({ success: true, data: db.prepare('SELECT * FROM broadcast_announcements ORDER BY created_at DESC LIMIT 20').all() });
});

adminRouter.post('/broadcast', (req, res) => {
  const title = String(req.body?.title || '').trim();
  const body = String(req.body?.body || '').trim();
  const targetRole = ['all', 'requester', 'provider'].includes(req.body?.targetRole) ? req.body.targetRole : 'all';
  if (title.length < 2 || body.length < 3) {
    return res.status(400).json({ success: false, error: { code: 'INVALID_BROADCAST', message: 'العنوان ونص الإشعار مطلوبان' } });
  }
  const db = getDb();
  const id = `brd-${Date.now()}`;
  db.prepare('INSERT INTO broadcast_announcements (id, title, body, target_role, created_by) VALUES (?, ?, ?, ?, ?)')
    .run(id, title, body, targetRole, req.user.email);
  const targets = targetRole === 'all'
    ? db.prepare("SELECT id FROM users WHERE role != 'admin'").all()
    : db.prepare('SELECT id FROM users WHERE role = ?').all(targetRole);
  for (const t of targets) {
    createNotification({ userId: t.id, type: 'BROADCAST', title, body });
  }
  res.status(201).json({ success: true, data: { id, sentCount: targets.length } });
});

// 10. CSV Export Reports
adminRouter.get('/export/:type', (req, res) => {
  const db = getDb();
  const type = req.params.type;
  let rows = [];
  if (type === 'audit_logs') {
    rows = db.prepare('SELECT id, event_type, severity, ip_address, created_at FROM security_audit_logs ORDER BY created_at DESC LIMIT 500').all();
  } else if (type === 'users') {
    rows = db.prepare('SELECT id, full_name, email, role, is_active, is_verified, created_at FROM users ORDER BY created_at DESC').all();
  } else if (type === 'transactions') {
    rows = db.prepare('SELECT id, user_id, type, amount_yer, status, reference_note, created_at FROM wallet_transactions ORDER BY created_at DESC').all();
  } else {
    return res.status(400).json({ success: false, error: { code: 'INVALID_EXPORT', message: 'Unsupported export type' } });
  }
  const headers = rows.length ? Object.keys(rows[0]) : ['empty'];
  const csv = [
    headers.join(','),
    ...rows.map((r) => headers.map((h) => `"${String(r[h] ?? '').replace(/"/g, '""')}"`).join(',')),
  ].join('\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="darb_${type}_report.csv"`);
  return res.send('\uFEFF' + csv);
});

module.exports = { enterprisePublicRoutes: publicRouter, enterpriseAdminRoutes: adminRouter };

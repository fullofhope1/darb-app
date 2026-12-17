const { getDb } = require('../shared/infrastructure/db');
const { logSecurityEvent } = require('../security/auditLogger');

function getUserPermissions(db, userId) {
  const rows = db
    .prepare(`
      SELECT DISTINCT p.code
      FROM user_roles ur
      JOIN role_permissions rp ON rp.role_id = ur.role_id
      JOIN permissions p ON p.id = rp.permission_id
      WHERE ur.user_id = ?
    `)
    .all(userId);
  return rows.map((r) => r.code);
}

function getUserRoleCodes(db, userId) {
  const rows = db
    .prepare(`
      SELECT r.code
      FROM user_roles ur
      JOIN roles r ON r.id = ur.role_id
      WHERE ur.user_id = ?
    `)
    .all(userId);
  return rows.map((r) => r.code);
}

function isUserSuspended(user) {
  if (!user || !user.suspension_until) return false;
  return new Date(user.suspension_until) > new Date();
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: 'غير مصرح بالوصول بدون تسجيل دخول.',
      });
    }

    const db = getDb();
    const roleCodes = getUserRoleCodes(db, req.user.id);
    const hasStaticRole = allowedRoles.includes(req.user.role);
    const hasStaffAdminRole = allowedRoles.includes('admin') && roleCodes.length > 0;

    if (!hasStaticRole && !hasStaffAdminRole) {
      logSecurityEvent({
        userId: req.user.id,
        eventType: 'RBAC_ACCESS_DENIED',
        severity: 'HIGH',
        req,
        details: `محاولة وصول غير مصرح بها للدور (${req.user.role}). الأدوار المطلوبة: ${allowedRoles.join(', ')}`,
      });
      return res.status(403).json({
        success: false,
        error: 'ليس لديك الصلاحية اللازمة لتنفيذ هذا الإجراء.',
      });
    }

    return next();
  };
}

function requirePermission(permissionCode) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, error: 'مطلوب تسجيل الدخول.' });
    }
    const db = getDb();
    const roleCodes = getUserRoleCodes(db, req.user.id);
    if (req.user.role === 'admin' && roleCodes.length === 0) {
      return next();
    }
    if (roleCodes.includes('super_admin')) {
      return next();
    }
    const perms = getUserPermissions(db, req.user.id);
    if (perms.includes(permissionCode)) {
      return next();
    }

    logSecurityEvent({
      userId: req.user.id,
      eventType: 'RBAC_PERMISSION_DENIED',
      severity: 'HIGH',
      req,
      details: `صلاحية مفقودة (${permissionCode}) للمستخدم #${req.user.id}`,
    });
    return res.status(403).json({
      success: false,
      error: 'لا تملك الصلاحية الإدارية المطلوبة لتنفيذ هذا الإجراء.',
    });
  };
}

function requireProvider(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ success: false, error: 'مطلوب تسجيل الدخول.' });
  }
  if (isUserSuspended(req.user)) {
    return res.status(403).json({
      success: false,
      error: `الحساب موقوف مؤقتاً عن العمل كمزود حتى ${req.user.suspension_until}.`,
    });
  }
  if (req.user.role === 'admin' || req.user.is_provider === 1) {
    return next();
  }
  logSecurityEvent({
    userId: req.user.id,
    eventType: 'RBAC_PROVIDER_REQUIRED',
    severity: 'WARN',
    req,
    details: 'محاولة تنفيذ إجراء مقدم خدمة بدون تفعيل ملف مقدم الخدمة.',
  });
  return res.status(403).json({
    success: false,
    error: 'يرجى تقديم طلب الانضمام كمقدم خدمة وانتظار اعتماد الإدارة أولاً.',
  });
}

function assertOwnerOrAdmin(req, res, ownerId, resourceLabel = 'المورد') {
  if (req.user.role === 'admin' || Number(req.user.id) === Number(ownerId)) {
    return true;
  }
  logSecurityEvent({
    userId: req.user.id,
    eventType: 'IDOR_BOLA_ATTEMPT',
    severity: 'CRITICAL',
    req,
    details: `محاولة وصول غير مشروع إلى (${resourceLabel}) يخص المستخدم #${ownerId}`,
  });
  res.status(403).json({
    success: false,
    error: `غير مسموح بالوصول إلى ${resourceLabel} لا يخص حسابك.`,
  });
  return false;
}

module.exports = {
  getUserPermissions,
  getUserRoleCodes,
  isUserSuspended,
  requireRole,
  requirePermission,
  requireProvider,
  assertOwnerOrAdmin,
};

const { decryptAtRest } = require('../../../security/crypto');
const { getUserPermissions, getUserRoleCodes } = require('../../../middleware/rbac');

function toSafeUser(db, user) {
  const catRows = db
    .prepare('SELECT category_id FROM provider_categories WHERE user_id = ?')
    .all(user.id);

  let phone = '';
  try {
    phone = decryptAtRest(user.phone_encrypted);
  } catch (_) {
    phone = '';
  }

  const roles = getUserRoleCodes(db, user.id);
  const permissions = user.role === 'admin' || roles.length > 0 ? getUserPermissions(db, user.id) : [];

  return {
    id: user.id,
    fullName: user.full_name,
    email: user.email,
    phone,
    role: user.role,
    roles,
    permissions,
    isProvider: Boolean(user.is_provider),
    kycStatus: user.kyc_status || 'none',
    kycDocType: user.kyc_doc_type || '',
    kycNotes: user.kyc_notes || '',
    kycRejectionReason: user.kyc_rejection_reason || '',
    isVerified: Boolean(user.is_verified),
    blueBadgeStatus: user.blue_badge_status || 'none',
    blueBadgeExpiresAt: user.blue_badge_expires_at || null,
    commitmentScore: user.commitment_score ?? 100,
    completedOrdersCount: user.completed_orders_count ?? 0,
    workMode: user.work_mode || 'both',
    experienceYears: user.experience_years ?? 1,
    referralCode: user.referral_code || '',
    suspensionUntil: user.suspension_until || null,
    emailVerified: Boolean(user.email_verified),
    phoneVerified: Boolean(user.phone_verified),
    bio: user.bio || '',
    specialty: user.specialty || '',
    country: user.country || 'اليمن',
    governorate: user.governorate || 'صنعاء',
    district: user.district || 'السبعين',
    city: user.city || 'صنعاء',
    latitude: user.latitude ?? null,
    longitude: user.longitude ?? null,
    serviceRadiusKm: user.service_radius_km ?? 25,
    preferredLang: user.preferred_lang || 'ar',
    isActive: Boolean(user.is_active),
    mfaEnabled: Boolean(user.mfa_enabled),
    categoryIds: catRows.map((c) => c.category_id),
    createdAt: user.created_at,
  };
}

module.exports = { toSafeUser };

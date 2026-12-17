const { PolicyBlockedError } = require('../../../shared/kernel/DomainError');
const { isUserSuspended } = require('../../../middleware/rbac');

const PHASES = {
  LAUNCH_FREE: 'LAUNCH_FREE',
  BADGE_MONETIZATION: 'BADGE_MONETIZATION',
  PROVIDER_SUBSCRIPTION: 'PROVIDER_SUBSCRIPTION',
};

function getSetting(db, key, fallback = '') {
  const row = db.prepare('SELECT value FROM platform_settings WHERE key = ?').get(key);
  return row ? row.value : fallback;
}

function getPlatformPolicySnapshot(db) {
  let localAccounts = [];
  try {
    localAccounts = JSON.parse(getSetting(db, 'local_payment_accounts', '[]'));
  } catch (_) {}

  return {
    monetizationPhase: getSetting(db, 'monetization_phase', PHASES.LAUNCH_FREE),
    blueBadgeFeeYer: Number(getSetting(db, 'blue_badge_fee_yer', '500')),
    blueBadgeFeeUsd: Number(getSetting(db, 'blue_badge_fee_usd', '1')),
    blueBadgeFeeSar: Number(getSetting(db, 'blue_badge_fee_sar', '4')),
    subscriptionMonthlyYer: Number(getSetting(db, 'subscription_monthly_yer', '500')),
    subscriptionMonthlyUsd: Number(getSetting(db, 'subscription_monthly_usd', '1')),
    requireServiceModeration: getSetting(db, 'require_service_moderation', 'false') === 'true',
    freeLaunchEndsAt: getSetting(db, 'free_launch_ends_at', '2027-06-01'),
    localPaymentAccounts: localAccounts,
  };
}

function getActivePaidSubscription(db, userId) {
  return db
    .prepare(`
      SELECT ps.*, sp.code, sp.name_ar, sp.name_en, sp.max_offers_per_month, sp.max_services, sp.price_monthly, sp.price_yer
      FROM provider_subscriptions ps
      JOIN subscription_plans sp ON sp.id = ps.plan_id
      WHERE ps.user_id = ?
        AND ps.status = 'active'
        AND (ps.expires_at IS NULL OR datetime(ps.expires_at) > datetime('now'))
      ORDER BY ps.id DESC
      LIMIT 1
    `)
    .get(userId);
}

/**
 * Enforces DARB's 3-Phase Monetization & Onboarding Policy:
 * - Requesters (clients) are ALWAYS 100% free in every phase.
 * - Providers must ALWAYS have approved onboarding (`kyc_status === 'approved'`) & not be suspended.
 * - In Phase 3 (`PROVIDER_SUBSCRIPTION`): unsubscribed providers can ONLY browse opportunities
 *   and finish already-accepted in-progress jobs; creating new services, applying to requests,
 *   or starting/replying to new inquiry chats is blocked until subscribed.
 */
function assertProviderCanAct(db, user, { action, isAlreadyAssignedToJob = false } = {}) {
  if (!user) {
    throw new PolicyBlockedError('يجب تسجيل الدخول أولاً.');
  }
  if (user.role === 'admin') return;

  if (!user.is_provider || user.kyc_status !== 'approved') {
    throw new PolicyBlockedError(
      'حسابك كمقدم خدمة بانتظار موافقة الإدارة على بياناتك ووثائقك.',
      'ONBOARDING_APPROVAL_REQUIRED'
    );
  }

  if (isUserSuspended(user)) {
    throw new PolicyBlockedError(
      `حسابك موقوف مؤقتاً عن العمل كمزود حتى ${user.suspension_until}.`,
      'PROVIDER_SUSPENDED'
    );
  }

  if (action === 'browse' || isAlreadyAssignedToJob) {
    return;
  }

  const policy = getPlatformPolicySnapshot(db);
  if (policy.monetizationPhase !== PHASES.PROVIDER_SUBSCRIPTION) {
    return;
  }

  const sub = getActivePaidSubscription(db, user.id);
  const isPaidActive = sub && (sub.price_monthly > 0 || sub.price_yer > 0 || sub.code !== 'free');
  if (!isPaidActive) {
    throw new PolicyBlockedError(
      'في مرحلة الاشتراك النشطة: يمكنك تصفح الطلبات فقط، ويلزم تفعيل باقة اشتراك لتقديم العروض أو استقبال العمل والتواصل الجديد.',
      'SUBSCRIPTION_REQUIRED'
    );
  }
}

module.exports = {
  PHASES,
  getSetting,
  getPlatformPolicySnapshot,
  getActivePaidSubscription,
  assertProviderCanAct,
};

const API_BASE = '/api/v1';
let accessToken = localStorage.getItem('darb_admin_token') || '';
let lang = 'ar';
let currentUser = null;
let cachedCategories = [];
let cachedRoles = [];
let cachedPermissions = [];

const $ = (id) => document.getElementById(id);

function escapeHtml(val) {
  return String(val ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function showToast(msg, isError = false) {
  const box = $('toastBox');
  box.textContent = msg;
  box.classList.remove('hidden', 'err');
  if (isError) box.classList.add('err');
  setTimeout(() => box.classList.add('hidden'), 4200);
}

function hasPerm(permCode) {
  if (!currentUser) return false;
  const roles = currentUser.roles || [];
  if (roles.includes('super_admin')) return true;
  if (currentUser.role === 'admin' && roles.length === 0) return true;
  return (currentUser.permissions || []).includes(permCode);
}

async function api(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...(options.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401) logout();
    throw new Error(data.error || 'فشل تنفيذ الطلب');
  }
  return data;
}

async function safeGet(path) {
  try {
    return await api(path);
  } catch (_) {
    return { data: [] };
  }
}

let adminWs = null;
let adminWsReconnectTimer = null;
let adminPollTimer = null;

function stopAdminRealtime() {
  if (adminWsReconnectTimer) clearTimeout(adminWsReconnectTimer);
  adminWsReconnectTimer = null;
  if (adminPollTimer) clearInterval(adminPollTimer);
  adminPollTimer = null;
  if (adminWs) {
    try { adminWs.close(); } catch {}
    adminWs = null;
  }
}

function connectAdminRealtime() {
  if (!accessToken) return;
  if (!adminPollTimer) {
    adminPollTimer = setInterval(() => {
      if (accessToken && document.visibilityState === 'visible') {
        loadAllData();
      }
    }, 8000);
  }
  if (adminWs && (adminWs.readyState === WebSocket.OPEN || adminWs.readyState === WebSocket.CONNECTING)) return;
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  try {
    adminWs = new WebSocket(`${proto}//${location.host}/ws?token=${encodeURIComponent(accessToken)}`);
    adminWs.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'admin_refresh' || msg.type === 'notification') {
          if (msg.notification?.title) {
            showToast(`${msg.notification.title}: ${msg.notification.body || ''}`);
          }
          loadAllData();
        }
      } catch {}
    };
    adminWs.onclose = () => {
      adminWs = null;
      if (accessToken) {
        adminWsReconnectTimer = setTimeout(connectAdminRealtime, 4000);
      }
    };
  } catch {}
}

function logout() {
  stopAdminRealtime();
  accessToken = '';
  currentUser = null;
  localStorage.removeItem('darb_admin_token');
  $('dashboardView').classList.add('hidden');
  $('loginView').classList.remove('hidden');
}

function toggleLang() {
  lang = lang === 'ar' ? 'en' : 'ar';
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  $('brandName').textContent = lang === 'ar' ? 'منصة درب' : 'DARB Platform';
  $('brandSub').textContent = lang === 'ar' ? 'بوابة الإدارة والرقابة' : 'Central Admin Portal';
  $('loginTitle').textContent = lang === 'ar' ? 'بوابة الإدارة المركزية' : 'DARB Admin Portal';
}

function applySidebarPermissions() {
  const roles = currentUser?.roles || [];
  $('staffBadge').textContent = `${currentUser.fullName} (${roles.join(', ') || currentUser.role})`;
  document.querySelectorAll('.nav-item[data-perm]').forEach((btn) => {
    const p = btn.dataset.perm;
    btn.classList.toggle('hidden', !hasPerm(p));
  });
}

async function loadAllData() {
  try {
    const me = await api('/auth/me');
    currentUser = me.data;
    const isAdminOrStaff = currentUser.role === 'admin' || (currentUser.roles && currentUser.roles.length > 0);
    if (!isAdminOrStaff) {
      logout();
      $('loginError').textContent = 'هذا الحساب ليس حساب إدارة. لوحة الويب مخصصة للمسؤولين والموظفين فقط.';
      $('loginError').classList.remove('hidden');
      return;
    }

    applySidebarPermissions();

    const [
      overview, settings, users, badges, proposals, categories,
      services, ads, payments, coupons, plans, subs, referrals,
      reqs, disputes, reports, roles, perms, logs, backups,
    ] = await Promise.all([
      safeGet('/admin/overview'),
      safeGet('/admin/settings'),
      safeGet('/admin/users'),
      hasPerm('badge.review') ? safeGet('/admin/blue-badge-requests') : Promise.resolve({ data: [] }),
      hasPerm('catalog.manage') ? safeGet('/admin/category-proposals') : Promise.resolve({ data: [] }),
      safeGet('/admin/categories'),
      hasPerm('moderation.manage') ? safeGet('/admin/services') : Promise.resolve({ data: [] }),
      safeGet('/admin/ads'),
      hasPerm('finance.manage') ? safeGet('/admin/payments') : Promise.resolve({ data: [] }),
      hasPerm('finance.manage') ? safeGet('/admin/coupons') : Promise.resolve({ data: [] }),
      safeGet('/admin/plans'),
      hasPerm('finance.manage') ? safeGet('/admin/subscriptions') : Promise.resolve({ data: [] }),
      hasPerm('finance.manage') ? safeGet('/admin/referrals') : Promise.resolve({ data: [] }),
      safeGet('/admin/requests'),
      safeGet('/admin/disputes'),
      safeGet('/admin/moderation-reports'),
      safeGet('/admin/roles'),
      safeGet('/admin/permissions'),
      hasPerm('security.view') ? safeGet('/admin/security-logs') : Promise.resolve({ data: [] }),
      hasPerm('settings.manage') ? safeGet('/admin/backups') : Promise.resolve({ data: [] }),
    ]);

    cachedCategories = categories.data || [];
    cachedRoles = roles.data || [];
    cachedPermissions = perms.data || [];

    renderOverview(overview.data || {});
    renderPolicyForm(settings.data || {});
    renderUsers(users.data || []);
    renderBlueBadges(badges.data || []);
    renderProposals(proposals.data || []);
    renderCategories(cachedCategories);
    renderServices(services.data || []);
    renderAds(ads.data || []);
    renderPayments(payments.data || []);
    renderCoupons(coupons.data || []);
    renderSubscriptions(plans.data || [], subs.data || []);
    renderReferrals(referrals.data || []);
    renderRequests(reqs.data || []);
    renderDisputes(disputes.data || [], reports.data || []);
    renderStaffAndRoles(users.data || [], cachedRoles, cachedPermissions);
    renderLogs(logs.data || [], backups.data || []);
  } catch (err) {
    console.error(err);
    showToast(err.message || 'تعذر تحميل البيانات', true);
  }
}

function updateNavBadge(tabKey, count) {
  const el = $(`badge-${tabKey}`);
  if (!el) return;
  const n = Number(count) || 0;
  el.textContent = n;
  el.classList.toggle('hidden', n <= 0);
}

function switchToTab(tabKey) {
  const btn = document.querySelector(`.nav-item[data-tab="${tabKey}"]`);
  if (!btn) return;
  document.querySelectorAll('.nav-item').forEach((b) => b.classList.remove('active'));
  document.querySelectorAll('.tab-panel').forEach((p) => p.classList.add('hidden'));
  btn.classList.add('active');
  $(`tab-${tabKey}`)?.classList.remove('hidden');
  $('pageTitle').textContent = btn.childNodes[0]?.textContent?.trim() || btn.textContent;
}

function renderOverview(k) {
  $('phaseBanner').textContent = `المرحلة الحالية: ${k.monetizationPhase || 'LAUNCH_FREE'}`;
  updateNavBadge('onboarding', k.pendingKyc || 0);
  updateNavBadge('badges', k.pendingBlueBadges || 0);
  updateNavBadge('categories', k.pendingCategoryProposals || 0);
  updateNavBadge('services', k.pendingServiceModeration || 0);
  updateNavBadge('finance', k.pendingPayments || 0);
  updateNavBadge('disputes', k.openDisputesCount || 0);

  const items = [
    ['المزودون بانتظار الاعتماد', k.pendingKyc || 0, 'onboarding'],
    ['طلبات الشارة الزرقاء ✓', k.pendingBlueBadges || 0, 'badges'],
    ['حوالات بانتظار المراجعة', k.pendingPayments || 0, 'finance'],
    ['مقترحات أقسام جديدة', k.pendingCategoryProposals || 0, 'categories'],
    ['خدمات بانتظار الموافقة', k.pendingServiceModeration || 0, 'services'],
    ['إجمالي المستخدمين', k.totalUsers || 0, 'onboarding'],
    ['المزودون المسجلون', k.totalProviders || 0, 'onboarding'],
    ['الأقسام الفعالة', k.categoriesCount || 0, 'categories'],
    ['الخدمات المنشورة', k.servicesCount || 0, 'services'],
    ['الطلبات المفتوحة', k.openRequestsCount || 0, 'requests'],
    ['النزاعات المفتوحة', k.openDisputesCount || 0, 'disputes'],
    ['أحداث أمنية عالية', k.highSecurityEvents || 0, 'security'],
  ];
  $('kpiGrid').innerHTML = items
    .map(([lbl, num, tab]) => `<div class="kpi-card clickable" data-goto="${tab}"><div class="num">${num}</div><div class="lbl">${lbl}</div></div>`)
    .join('');
  $('kpiGrid').querySelectorAll('.kpi-card[data-goto]').forEach((card) => {
    card.addEventListener('click', () => {
      switchToTab(card.dataset.goto);
      loadAllData();
    });
  });
}

function renderPolicyForm(s) {
  if (!s.monetizationPhase) return;
  $('policyPhase').value = s.monetizationPhase;
  $('badgeFeeYer').value = s.blueBadgeFeeYer ?? 500;
  $('badgeFeeUsd').value = s.blueBadgeFeeUsd ?? 1;
  $('subFeeYer').value = s.subscriptionMonthlyYer ?? 500;
  $('subFeeUsd').value = s.subscriptionMonthlyUsd ?? 1;
  $('reqServModChk').checked = Boolean(s.requireServiceModeration);
}

let allUsersCache = [];
function renderUsers(list) {
  allUsersCache = list;
  const filter = $('userFilterSelect').value;
  const filtered = list.filter((u) => {
    if (filter === 'pending_kyc') return u.isProvider && u.kycStatus === 'pending';
    if (filter === 'providers') return u.isProvider;
    return true;
  });

  $('usersTable').innerHTML = `
    <thead><tr><th>الاسم</th><th>البريد</th><th>التخصص والمنطقة</th><th>القبول (KYC)</th><th>الشارة الزرقاء</th><th>الالتزام</th><th>إجراء</th></tr></thead>
    <tbody>
      ${filtered
        .map((u) => {
          const mediaMatch = String(u.kycNotes || '').match(/\[docMediaId:(\d+)\]/);
          const docMediaId = mediaMatch ? mediaMatch[1] : null;
          const kycBadge =
            u.kycStatus === 'approved'
              ? '<span class="badge badge-green">معتمد</span>'
              : u.kycStatus === 'pending'
                ? '<span class="badge badge-gold">بانتظار الموافقة</span>'
                : u.kycStatus === 'rejected'
                  ? '<span class="badge badge-red">مرفوض</span>'
                  : '<span class="badge badge-gray">عميل</span>';
          const bbBadge = u.blueBadgeStatus === 'active'
            ? '<span class="badge badge-blue">✓ موثق</span>'
            : `<span class="badge badge-gray">${escapeHtml(u.blueBadgeStatus || 'none')}</span>`;

          return `
            <tr>
              <td><strong>${escapeHtml(u.fullName)}</strong><br><small>${u.isActive ? 'نشط' : 'موقوف'}</small></td>
              <td>${escapeHtml(u.email)}</td>
              <td>${escapeHtml(u.specialty || '-')}<br><small>${escapeHtml(u.governorate)}${u.city && u.city !== u.governorate ? ' - ' + escapeHtml(u.city) : ''}</small><br><small>${escapeHtml(u.kycNotes || '')}</small></td>
              <td>${kycBadge}</td>
              <td>${bbBadge}</td>
              <td>${u.commitmentScore ?? 100}%</td>
              <td>
                <div class="btn-row">
                  ${docMediaId ? `<button class="btn-outline small" data-action="view-media" data-id="${docMediaId}">عرض الوثيقة</button>` : ''}
                  ${u.isProvider && u.kycStatus !== 'approved' ? `<button class="btn-gold small" data-action="kyc-approve" data-id="${u.id}">اعتماد المزود</button>` : ''}
                  ${u.isProvider && u.kycStatus === 'pending' ? `<button class="btn-danger small" data-action="kyc-reject" data-id="${u.id}">رفض</button>` : ''}
                  ${u.id !== currentUser?.id ? `<button class="btn-outline small" data-action="toggle-active" data-id="${u.id}" data-active="${!u.isActive}">${u.isActive ? 'تعطيل' : 'تفعيل'}</button>` : ''}
                </div>
              </td>
            </tr>
          `;
        })
        .join('') || '<tr><td colspan="7">لا توجد عناصر مطابقة للفلتر الحالي.</td></tr>'}
    </tbody>
  `;
}

function renderBlueBadges(list) {
  $('blueBadgesTable').innerHTML = `
    <thead><tr><th>المزود</th><th>التخصص</th><th>الأداء</th><th>الدفع والمبلغ</th><th>الحالة</th><th>إجراء</th></tr></thead>
    <tbody>
      ${list
        .map(
          (b) => `
          <tr>
            <td><strong>${escapeHtml(b.userName)}</strong><br><small>${escapeHtml(b.userEmail)}</small></td>
            <td>${escapeHtml(b.specialty)}<br><small>${escapeHtml(b.notes)}</small></td>
            <td>الالتزام: ${b.commitmentScore ?? 100}%<br><small>طلبات مكتملة: ${b.completedOrdersCount ?? 0}</small></td>
            <td>${b.amount ?? 0} ${escapeHtml(b.currency || 'YER')}<br><small>مرجع: ${escapeHtml(b.paymentRef || '-')}</small></td>
            <td><span class="badge ${b.status === 'approved' ? 'badge-blue' : b.status === 'pending' ? 'badge-gold' : 'badge-red'}">${escapeHtml(b.status)}</span></td>
            <td>
              <div class="btn-row">
                ${b.receiptMediaId ? `<button class="btn-outline small" data-action="view-media" data-id="${b.receiptMediaId}">الإيصال</button>` : ''}
                ${b.status === 'pending' ? `<button class="btn-gold small" data-action="badge-decide" data-id="${b.id}" data-status="approved">منح الشارة ✓</button>` : ''}
                ${b.status === 'pending' ? `<button class="btn-danger small" data-action="badge-decide" data-id="${b.id}" data-status="rejected">رفض</button>` : ''}
                ${b.status === 'approved' ? `<button class="btn-danger small" data-action="badge-decide" data-id="${b.id}" data-status="revoked">سحب الشارة</button>` : ''}
              </div>
            </td>
          </tr>
        `
        )
        .join('') || '<tr><td colspan="6">لا توجد طلبات شارة زرقاء حالياً.</td></tr>'}
    </tbody>
  `;
}

function renderProposals(list) {
  $('proposalsTable').innerHTML = `
    <thead><tr><th>المقترح</th><th>مقدّم من</th><th>الحالة</th><th>الإجراء</th></tr></thead>
    <tbody>
      ${list
        .map(
          (p) => `
          <tr>
            <td><strong>${escapeHtml(p.nameAr)}</strong> / ${escapeHtml(p.nameEn)}<br><small>${escapeHtml(p.description)}</small></td>
            <td>${escapeHtml(p.proposedByName)}<br><small>${escapeHtml(p.proposedByEmail)}</small></td>
            <td><span class="badge ${p.status === 'approved' ? 'badge-green' : p.status === 'pending' ? 'badge-gold' : 'badge-gray'}">${escapeHtml(p.status)}</span></td>
            <td>
              ${
                p.status === 'pending'
                  ? `<div class="btn-row">
                      <button class="btn-gold small" data-action="proposal-approve" data-id="${p.id}">موافقة وإضافة</button>
                      <button class="btn-outline small" data-action="proposal-merge" data-id="${p.id}">دمج بقسم حالي</button>
                      <button class="btn-danger small" data-action="proposal-reject" data-id="${p.id}">رفض</button>
                    </div>`
                  : `<small>${escapeHtml(p.adminNote || p.status)}</small>`
              }
            </td>
          </tr>
        `
        )
        .join('') || '<tr><td colspan="4">لا توجد مقترحات أقسام.</td></tr>'}
    </tbody>
  `;
}

function renderCategories(list) {
  $('categoriesTable').innerHTML = `
    <thead><tr><th>#</th><th>العربية</th><th>English</th><th>النطاق والرقابة</th><th>أقسام ذات صلة</th><th>إجراء</th></tr></thead>
    <tbody>
      ${list
        .map(
          (c) => `
          <tr>
            <td>${c.id}</td>
            <td><strong>${escapeHtml(c.nameAr)}</strong></td>
            <td>${escapeHtml(c.nameEn)}</td>
            <td>
              ${c.isSensitive ? '<span class="badge badge-gold">حساسة</span>' : '<span class="badge badge-gray">عادية</span>'}
              ${c.supportsRemote ? '<span class="badge badge-blue">عن بُعد</span>' : ''}
              ${c.supportsOnsite ? '<span class="badge badge-green">حضوري</span>' : ''}
            </td>
            <td>${(c.relatedCategoryIds || []).length} قسم مرتبط</td>
            <td>
              <button class="btn-outline small" data-action="edit-relations" data-id="${c.id}">ربط التخصصات</button>
            </td>
          </tr>
        `
        )
        .join('')}
    </tbody>
  `;
}

function renderServices(list) {
  $('servicesTable').innerHTML = `
    <thead><tr><th>الخدمة</th><th>المزود والقسم</th><th>السعر والنمط</th><th>المراجعة</th><th>إجراء</th></tr></thead>
    <tbody>
      ${list
        .map(
          (s) => `
          <tr>
            <td><strong>${escapeHtml(s.title)}</strong></td>
            <td>${escapeHtml(s.providerName)}<br><small>${escapeHtml(s.categoryName)}</small></td>
            <td>${s.price} ${escapeHtml(s.currency)} (${escapeHtml(s.deliveryMode)})</td>
            <td><span class="badge ${s.moderationStatus === 'approved' ? 'badge-green' : s.moderationStatus === 'pending_review' ? 'badge-gold' : 'badge-red'}">${escapeHtml(s.moderationStatus)}</span></td>
            <td>
              <div class="btn-row">
                ${s.moderationStatus !== 'approved' ? `<button class="btn-gold small" data-action="service-mod" data-id="${s.id}" data-status="approved">اعتماد</button>` : ''}
                ${s.moderationStatus !== 'suspended' ? `<button class="btn-danger small" data-action="service-mod" data-id="${s.id}" data-status="suspended">إيقاف</button>` : ''}
              </div>
            </td>
          </tr>
        `
        )
        .join('') || '<tr><td colspan="5">لا توجد خدمات.</td></tr>'}
    </tbody>
  `;
}

function renderAds(list) {
  $('adsTable').innerHTML = `
    <thead><tr><th>العنوان</th><th>المدينة</th><th>الحالة</th><th>إجراء</th></tr></thead>
    <tbody>
      ${list
        .map(
          (a) => `
          <tr>
            <td><strong>${escapeHtml(a.titleAr)}</strong></td>
            <td>${escapeHtml(a.targetCity)}</td>
            <td><span class="badge ${a.status === 'active' ? 'badge-green' : 'badge-gray'}">${escapeHtml(a.status)}</span></td>
            <td><button class="btn-outline small" data-action="toggle-ad" data-id="${a.id}" data-status="${a.status === 'active' ? 'paused' : 'active'}">${a.status === 'active' ? 'إيقاف' : 'تفعيل'}</button></td>
          </tr>
        `
        )
        .join('')}
    </tbody>
  `;
}

function renderPayments(list) {
  $('paymentsTable').innerHTML = `
    <thead><tr><th>المستخدم</th><th>الغرض</th><th>المبلغ</th><th>الطريقة والمرجع</th><th>الحالة</th><th>إجراء</th></tr></thead>
    <tbody>
      ${list
        .map(
          (p) => `
          <tr>
            <td><strong>${escapeHtml(p.userName)}</strong><br><small>${escapeHtml(p.userEmail)}</small></td>
            <td>${escapeHtml(p.purpose)}</td>
            <td><strong>${p.amount} ${escapeHtml(p.currency)}</strong>${p.couponCode ? `<br><small>كوبون: ${escapeHtml(p.couponCode)}</small>` : ''}</td>
            <td>${escapeHtml(p.paymentMethod)}<br><small>${escapeHtml(p.paymentRef || '-')}</small></td>
            <td><span class="badge ${p.status === 'approved' ? 'badge-green' : p.status === 'pending' ? 'badge-gold' : 'badge-red'}">${escapeHtml(p.status)}</span></td>
            <td>
              <div class="btn-row">
                ${p.receiptMediaId ? `<button class="btn-outline small" data-action="view-media" data-id="${p.receiptMediaId}">الإيصال</button>` : ''}
                ${p.status === 'pending' ? `<button class="btn-gold small" data-action="payment-decide" data-id="${p.id}" data-ok="true">اعتماد الدفع</button>` : ''}
                ${p.status === 'pending' ? `<button class="btn-danger small" data-action="payment-decide" data-id="${p.id}" data-ok="false">رفض</button>` : ''}
              </div>
            </td>
          </tr>
        `
        )
        .join('') || '<tr><td colspan="6">لا توجد معاملات مالية مسجلة.</td></tr>'}
    </tbody>
  `;
}

function renderCoupons(list) {
  $('couponsTable').innerHTML = `
    <thead><tr><th>الكود</th><th>الخصم</th><th>النطاق</th><th>الاستخدام</th><th>الحالة</th><th>إجراء</th></tr></thead>
    <tbody>
      ${list
        .map(
          (c) => `
          <tr>
            <td><strong>${escapeHtml(c.code)}</strong></td>
            <td>${c.discountValue} ${c.discountType === 'percent' ? '%' : escapeHtml(c.currency)}</td>
            <td>${escapeHtml(c.appliesTo)}</td>
            <td>${c.usedCount} / ${c.maxUses}</td>
            <td><span class="badge ${c.isActive ? 'badge-green' : 'badge-gray'}">${c.isActive ? 'فعّال' : 'معطّل'}</span></td>
            <td><button class="btn-outline small" data-action="toggle-coupon" data-id="${c.id}" data-active="${!c.isActive}">${c.isActive ? 'تعطيل' : 'تفعيل'}</button></td>
          </tr>
        `
        )
        .join('')}
    </tbody>
  `;
}

function renderSubscriptions(plans, subs) {
  $('subscriptionsTable').innerHTML = `
    <thead><tr><th>المستخدم</th><th>الباقة</th><th>المرجع</th><th>الحالة</th><th>إجراء</th></tr></thead>
    <tbody>
      ${subs
        .map(
          (s) => `
          <tr>
            <td>${escapeHtml(s.userName)}<br><small>${escapeHtml(s.userEmail)}</small></td>
            <td>${escapeHtml(s.planName)} (${s.priceMonthly}$)</td>
            <td>${escapeHtml(s.paymentRef)}</td>
            <td><span class="badge ${s.status === 'active' ? 'badge-green' : s.status === 'pending' ? 'badge-gold' : 'badge-gray'}">${escapeHtml(s.status)}</span></td>
            <td>${s.status === 'pending' ? `<button class="btn-gold small" data-action="activate-sub" data-id="${s.id}">تفعيل</button>` : ''}</td>
          </tr>
        `
        )
        .join('')}
    </tbody>
  `;
}

function renderReferrals(list) {
  $('referralsTable').innerHTML = `
    <thead><tr><th>الداعي</th><th>المدعو</th><th>كود الإحالة</th><th>المكافأة</th><th>الحالة</th></tr></thead>
    <tbody>
      ${list
        .map(
          (r) => `
          <tr>
            <td>${escapeHtml(r.referrerName)}</td>
            <td>${escapeHtml(r.referredName)}</td>
            <td><strong>${escapeHtml(r.referralCode)}</strong></td>
            <td>${r.rewardValue} (${escapeHtml(r.rewardType)})</td>
            <td><span class="badge ${r.status === 'rewarded' ? 'badge-green' : 'badge-gold'}">${escapeHtml(r.status)}</span></td>
          </tr>
        `
        )
        .join('') || '<tr><td colspan="5">لا توجد إحالات مسجلة.</td></tr>'}
    </tbody>
  `;
}

function renderRequests(list) {
  $('requestsTable').innerHTML = `
    <thead><tr><th>الطلب</th><th>العميل</th><th>المزود</th><th>النمط والميزانية</th><th>الحالة</th></tr></thead>
    <tbody>
      ${list
        .map(
          (r) => `
          <tr>
            <td><strong>${escapeHtml(r.title)}</strong><br><small>${escapeHtml(r.categoryName)}</small></td>
            <td>${escapeHtml(r.requesterName)}</td>
            <td>${escapeHtml(r.providerName || 'مفتوح للعروض')}</td>
            <td>${escapeHtml(r.deliveryMode || 'onsite')} • ${r.agreedPrice || r.budget} ${escapeHtml(r.currency || 'USD')}</td>
            <td><span class="badge badge-gold">${escapeHtml(r.status)}</span></td>
          </tr>
        `
        )
        .join('')}
    </tbody>
  `;
}

function renderDisputes(disputes, reports) {
  $('disputesTable').innerHTML = `
    <thead><tr><th>الطلب والسبب</th><th>رافع النزاع</th><th>المزود</th><th>الحالة والقرار</th><th>إجراء</th></tr></thead>
    <tbody>
      ${disputes
        .map(
          (d) => `
          <tr>
            <td><strong>${escapeHtml(d.requestTitle)}</strong><br>${escapeHtml(d.reason)}<br><small>${escapeHtml(d.description)}</small></td>
            <td>${escapeHtml(d.raisedByName)}</td>
            <td>${escapeHtml(d.providerName || '-')}</td>
            <td><span class="badge ${d.status === 'resolved' ? 'badge-green' : 'badge-red'}">${escapeHtml(d.status)}</span><br><small>${escapeHtml(d.decisionAction || '')} ${escapeHtml(d.resolutionNote || '')}</small></td>
            <td>${d.status === 'open' ? `<button class="btn-danger small" data-action="open-dispute-modal" data-id="${d.id}" data-provider="${d.providerId || ''}">حكم وعقوبة</button>` : 'محسوم'}</td>
          </tr>
        `
        )
        .join('') || '<tr><td colspan="5">لا توجد نزاعات حالياً.</td></tr>'}
    </tbody>
  `;

  $('reportsTable').innerHTML = `
    <thead><tr><th>النوع</th><th>السبب</th><th>المبلّغ</th><th>الحالة</th><th>إجراء</th></tr></thead>
    <tbody>
      ${reports
        .map(
          (r) => `
          <tr>
            <td>${escapeHtml(r.targetType)} #${r.targetId}</td>
            <td>${escapeHtml(r.reason)}</td>
            <td>${escapeHtml(r.reporterName)}</td>
            <td>${escapeHtml(r.status)}</td>
            <td>${r.status === 'open' ? `<button class="btn-gold small" data-action="resolve-report" data-id="${r.id}">معالجة</button>` : 'تم'}</td>
          </tr>
        `
        )
        .join('') || '<tr><td colspan="5">لا توجد بلاغات.</td></tr>'}
    </tbody>
  `;
}

function renderStaffAndRoles(users, roles, perms) {
  $('rolePermsCheckboxes').innerHTML = perms
    .map(
      (p) =>
        `<label class="chk"><input type="checkbox" name="rolePerm" value="${escapeHtml(p.code)}" /> ${escapeHtml(p.descriptionAr)} (${escapeHtml(p.code)})</label>`
    )
    .join('');

  $('rolesTable').innerHTML = `
    <thead><tr><th>الكود</th><th>الاسم</th><th>الصلاحيات الممنوحة</th></tr></thead>
    <tbody>
      ${roles
        .map(
          (r) => `
          <tr>
            <td><strong>${escapeHtml(r.code)}</strong></td>
            <td>${escapeHtml(r.nameAr)} (${escapeHtml(r.nameEn)})</td>
            <td>${(r.permissions || []).map((p) => `<span class="badge badge-gray">${escapeHtml(p)}</span>`).join(' ')}</td>
          </tr>
        `
        )
        .join('')}
    </tbody>
  `;

  $('staffUsersTable').innerHTML = `
    <thead><tr><th>المستخدم</th><th>البريد</th><th>الأدوار الحالية</th><th>إجراء</th></tr></thead>
    <tbody>
      ${users
        .slice(0, 30)
        .map(
          (u) => `
          <tr>
            <td>${escapeHtml(u.fullName)}</td>
            <td>${escapeHtml(u.email)}</td>
            <td>${(u.roles || []).map((r) => `<span class="badge badge-blue">${escapeHtml(r)}</span>`).join(' ') || escapeHtml(u.role)}</td>
            <td><button class="btn-outline small" data-action="assign-roles" data-id="${u.id}">تعديل الأدوار</button></td>
          </tr>
        `
        )
        .join('')}
    </tbody>
  `;
}

function renderLogs(logs, backups = []) {
  const bTable = $('backupsTable');
  if (bTable) {
    bTable.innerHTML = `
      <thead><tr><th>اسم النسخة</th><th>الحجم</th><th>التاريخ</th></tr></thead>
      <tbody>
        ${backups
          .map(
            (b) => `
            <tr>
              <td>${escapeHtml(b.fileName)}</td>
              <td>${Math.max(1, Math.round((b.sizeBytes || 0) / 1024))} KB</td>
              <td>${escapeHtml(b.createdAt)}</td>
            </tr>
          `
          )
          .join('') || '<tr><td colspan="3">لا توجد نسخ احتياطية مسجلة بعد.</td></tr>'}
      </tbody>
    `;
  }

  $('logsTable').innerHTML = `
    <thead><tr><th>الوقت</th><th>الخطورة</th><th>الحدث</th><th>التفاصيل</th></tr></thead>
    <tbody>
      ${logs
        .map(
          (l) => `
          <tr>
            <td>${escapeHtml(l.createdAt)}</td>
            <td><span class="badge ${l.severity === 'CRITICAL' || l.severity === 'HIGH' ? 'badge-red' : 'badge-gray'}">${escapeHtml(l.severity)}</span></td>
            <td>${escapeHtml(l.eventType)}</td>
            <td>${escapeHtml(l.details)}</td>
          </tr>
        `
        )
        .join('')}
    </tbody>
  `;
}

function openModal(title, htmlContent) {
  $('modalTitle').textContent = title;
  $('modalBody').innerHTML = htmlContent;
  $('modalOverlay').classList.remove('hidden');
}

function closeModal() {
  $('modalOverlay').classList.add('hidden');
  $('modalBody').innerHTML = '';
}

async function openMediaPreview(mediaId) {
  openModal(`معاينة المرفق #${mediaId}`, '<p>جاري تحميل الملف الآمن...</p>');
  try {
    const res = await fetch(`${API_BASE}/media/${mediaId}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) throw new Error('تعذر تحميل المرفق أو غير مصرح.');
    const contentType = res.headers.get('content-type') || '';
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    if (contentType.includes('pdf')) {
      $('modalBody').innerHTML = `<p>ملف PDF موثق:</p><a href="${url}" download="document_${mediaId}.pdf" class="btn-primary">تحميل PDF</a>`;
    } else {
      $('modalBody').innerHTML = `<img src="${url}" alt="Document preview" />`;
    }
  } catch (err) {
    $('modalBody').innerHTML = `<div class="error-box">${escapeHtml(err.message)}</div>`;
  }
}

// Event Delegation for ALL dynamic table actions (CSP compliant - zero inline onclick!)
document.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const action = btn.dataset.action;
  const id = Number(btn.dataset.id);

  try {
    if (action === 'view-media') {
      await openMediaPreview(id);
    } else if (action === 'kyc-approve') {
      await api(`/admin/users/${id}/kyc`, { method: 'PATCH', body: JSON.stringify({ kycStatus: 'approved', isVerified: true }) });
      showToast('تم اعتماد انضمام المزود بنجاح.');
      await loadAllData();
    } else if (action === 'kyc-reject') {
      openModal(
        'رفض انضمام المزود',
        `<form id="modalForm"><label>سبب الرفض</label><textarea id="mReason" required placeholder="مثال: الوثيقة غير واضحة أو التخصص غير مطابق"></textarea><button type="submit" class="btn-danger mt-12">تأكيد الرفض</button></form>`
      );
      $('modalForm').onsubmit = async (ev) => {
        ev.preventDefault();
        await api(`/admin/users/${id}/kyc`, {
          method: 'PATCH',
          body: JSON.stringify({ kycStatus: 'rejected', isVerified: false, rejectionReason: $('mReason').value }),
        });
        closeModal();
        showToast('تم رفض الطلب وإشعار المستخدم.');
        await loadAllData();
      };
    } else if (action === 'toggle-active') {
      await api(`/admin/users/${id}/status`, { method: 'PATCH', body: JSON.stringify({ isActive: btn.dataset.active === 'true' }) });
      showToast('تم تحديث حالة الحساب.');
      await loadAllData();
    } else if (action === 'badge-decide') {
      await api(`/admin/blue-badge-requests/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: btn.dataset.status, decisionNote: 'قرار الإدارة من البوابة المركزية' }),
      });
      showToast('تم تحديث حالة الشارة الزرقاء ✓.');
      await loadAllData();
    } else if (action === 'proposal-approve') {
      await api(`/admin/category-proposals/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'approved', adminNote: 'تمت الموافقة وإدراج القسم.' }),
      });
      showToast('تمت الموافقة وإنشاء القسم الجديد.');
      await loadAllData();
    } else if (action === 'proposal-merge') {
      const opts = cachedCategories.map((c) => `<option value="${c.id}">${escapeHtml(c.nameAr)}</option>`).join('');
      openModal(
        'دمج المقترح مع قسم حالي',
        `<form id="modalForm"><label>اختر القسم المستهدف</label><select id="mTargetCat">${opts}</select><button type="submit" class="btn-primary mt-12">تنفيذ الدمج</button></form>`
      );
      $('modalForm').onsubmit = async (ev) => {
        ev.preventDefault();
        await api(`/admin/category-proposals/${id}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'merged', targetCategoryId: Number($('mTargetCat').value), adminNote: 'تم الدمج مع قسم قائم.' }),
        });
        closeModal();
        showToast('تم دمج المقترح بنجاح.');
        await loadAllData();
      };
    } else if (action === 'proposal-reject') {
      await api(`/admin/category-proposals/${id}`, { method: 'PATCH', body: JSON.stringify({ status: 'rejected', adminNote: 'غير مطابق لمعايير الأقسام' }) });
      showToast('تم رفض المقترح.');
      await loadAllData();
    } else if (action === 'edit-relations') {
      const current = cachedCategories.find((c) => c.id === id);
      const currentSet = new Set(current?.relatedCategoryIds || []);
      const chks = cachedCategories
        .filter((c) => c.id !== id)
        .map((c) => `<label class="chk"><input type="checkbox" name="relCat" value="${c.id}" ${currentSet.has(c.id) ? 'checked' : ''} /> ${escapeHtml(c.nameAr)}</label>`)
        .join('');
      openModal(
        `ربط الأقسام ذات الصلة لـ: ${escapeHtml(current?.nameAr)}`,
        `<form id="modalForm"><div class="perm-grid">${chks}</div><button type="submit" class="btn-primary mt-12">حفظ العلاقات</button></form>`
      );
      $('modalForm').onsubmit = async (ev) => {
        ev.preventDefault();
        const relatedCategoryIds = [...document.querySelectorAll('input[name="relCat"]:checked')].map((x) => Number(x.value));
        await api(`/admin/categories/${id}/relations`, { method: 'PUT', body: JSON.stringify({ relatedCategoryIds }) });
        closeModal();
        showToast('تم تحديث الأقسام ذات الصلة.');
        await loadAllData();
      };
    } else if (action === 'service-mod') {
      await api(`/admin/services/${id}/moderation`, { method: 'PATCH', body: JSON.stringify({ moderationStatus: btn.dataset.status }) });
      showToast('تم تحديث حالة مراجعة الخدمة.');
      await loadAllData();
    } else if (action === 'toggle-ad') {
      await api(`/admin/ads/${id}`, { method: 'PATCH', body: JSON.stringify({ status: btn.dataset.status }) });
      await loadAllData();
    } else if (action === 'payment-decide') {
      await api(`/admin/payments/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ approved: btn.dataset.ok === 'true', reviewNote: 'تمت المراجعة المالية' }),
      });
      showToast('تمت معالجة الدفعة المالية.');
      await loadAllData();
    } else if (action === 'toggle-coupon') {
      await api(`/admin/coupons/${id}`, { method: 'PATCH', body: JSON.stringify({ isActive: btn.dataset.active === 'true' }) });
      await loadAllData();
    } else if (action === 'activate-sub') {
      await api(`/admin/subscriptions/${id}`, { method: 'PATCH', body: JSON.stringify({ status: 'active' }) });
      await loadAllData();
    } else if (action === 'open-dispute-modal') {
      openModal(
        `حسم النزاع #${id} وتطبيق العقوبة`,
        `<form id="modalForm">
          <label>نوع الإجراء / العقوبة</label>
          <select id="mAction">
            <option value="none">إغلاق بدون عقوبة</option>
            <option value="warning">إنذار رسمي</option>
            <option value="commitment_penalty">خصم نقاط الالتزام</option>
            <option value="badge_revoked">سحب الشارة الزرقاء ✓ + خصم التزام</option>
            <option value="temp_suspend">إيقاف مؤقت للمزود</option>
            <option value="perm_ban">حظر دائم للحساب</option>
          </select>
          <label>نقاط الخصم (0-50)</label><input id="mPoints" type="number" value="10" min="0" max="50" />
          <label>أيام الإيقاف المؤقت</label><input id="mDays" type="number" value="7" min="0" max="365" />
          <label>ملاحظة القرار</label><textarea id="mNote" required placeholder="ملخص التحقيق والقرار الإداري"></textarea>
          <button type="submit" class="btn-danger mt-12">اعتماد وتنفيذ الحكم</button>
        </form>`
      );
      $('modalForm').onsubmit = async (ev) => {
        ev.preventDefault();
        await api(`/admin/disputes/${id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            status: 'resolved',
            decisionAction: $('mAction').value,
            penaltyPoints: Number($('mPoints').value || 0),
            suspendDays: Number($('mDays').value || 0),
            resolutionNote: $('mNote').value,
          }),
        });
        closeModal();
        showToast('تم تنفيذ الحكم وإشعار الأطراف.');
        await loadAllData();
      };
    } else if (action === 'resolve-report') {
      await api(`/admin/moderation-reports/${id}`, { method: 'PATCH', body: JSON.stringify({ status: 'resolved' }) });
      await loadAllData();
    } else if (action === 'assign-roles') {
      const target = allUsersCache.find((u) => u.id === id);
      const currentRoles = new Set(target?.roles || []);
      const chks = cachedRoles
        .map((r) => `<label class="chk"><input type="checkbox" name="uRole" value="${escapeHtml(r.code)}" ${currentRoles.has(r.code) ? 'checked' : ''} /> ${escapeHtml(r.nameAr)} (${escapeHtml(r.code)})</label>`)
        .join('');
      openModal(
        `أدوار الموظف: ${escapeHtml(target?.fullName)}`,
        `<form id="modalForm"><div class="perm-grid">${chks}</div><button type="submit" class="btn-primary mt-12">حفظ الأدوار</button></form>`
      );
      $('modalForm').onsubmit = async (ev) => {
        ev.preventDefault();
        const roleCodes = [...document.querySelectorAll('input[name="uRole"]:checked')].map((x) => x.value);
        await api(`/admin/users/${id}/roles`, { method: 'PUT', body: JSON.stringify({ roleCodes }) });
        closeModal();
        showToast('تم تحديث أدوار الموظف.');
        await loadAllData();
      };
    }
  } catch (err) {
    showToast(err.message, true);
  }
});

// Form Submissions
$('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('loginError').classList.add('hidden');
  try {
    const res = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: $('emailInput').value, password: $('passwordInput').value }),
    });
    const u = res.data.user;
    if (!u || (u.role !== 'admin' && !(u.roles && u.roles.length > 0))) {
      throw new Error('غير مصرح: بوابة الإدارة للمسؤولين والموظفين فقط.');
    }
    accessToken = res.data.accessToken;
    localStorage.setItem('darb_admin_token', accessToken);
    $('loginView').classList.add('hidden');
    $('dashboardView').classList.remove('hidden');
    await loadAllData();
    connectAdminRealtime();
  } catch (err) {
    $('loginError').textContent = err.message;
    $('loginError').classList.remove('hidden');
  }
});

$('userFilterSelect').addEventListener('change', () => renderUsers(allUsersCache));
$('closeModalBtn').addEventListener('click', closeModal);
$('logoutBtn').addEventListener('click', logout);
$('refreshBtn').addEventListener('click', loadAllData);
$('toggleLangBtn').addEventListener('click', toggleLang);
$('toggleLangLogin').addEventListener('click', toggleLang);

document.querySelectorAll('.nav-item').forEach((btn) => {
  btn.addEventListener('click', () => {
    switchToTab(btn.dataset.tab);
    loadAllData();
  });
});

$('policyForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/admin/settings', {
      method: 'PUT',
      body: JSON.stringify({
        monetizationPhase: $('policyPhase').value,
        blueBadgeFeeYer: Number($('badgeFeeYer').value),
        blueBadgeFeeUsd: Number($('badgeFeeUsd').value),
        subscriptionMonthlyYer: Number($('subFeeYer').value),
        subscriptionMonthlyUsd: Number($('subFeeUsd').value),
        requireServiceModeration: $('reqServModChk').checked,
      }),
    });
    showToast('تم حفظ وتفعيل سياسة المراحل بنجاح.');
    await loadAllData();
  } catch (err) {
    showToast(err.message, true);
  }
});

$('addCategoryForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/admin/categories', {
      method: 'POST',
      body: JSON.stringify({
        nameAr: $('catNameAr').value,
        nameEn: $('catNameEn').value,
        descriptionAr: $('catDescAr').value,
        isSensitive: $('catSensitive').checked,
        supportsRemote: $('catRemote').checked,
        supportsOnsite: $('catOnsite').checked,
        requiresServiceApproval: $('catModReq').checked,
      }),
    });
    e.target.reset();
    showToast('تمت إضافة القسم.');
    await loadAllData();
  } catch (err) {
    showToast(err.message, true);
  }
});

$('addCouponForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/admin/coupons', {
      method: 'POST',
      body: JSON.stringify({
        code: $('cpCode').value,
        discountType: $('cpType').value,
        discountValue: Number($('cpValue').value),
        currency: $('cpCurrency').value,
        appliesTo: $('cpApplies').value,
        maxUses: Number($('cpMaxUses').value || 100),
      }),
    });
    e.target.reset();
    showToast('تم إنشاء الكوبون.');
    await loadAllData();
  } catch (err) {
    showToast(err.message, true);
  }
});

$('addPlanForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/admin/plans', {
      method: 'POST',
      body: JSON.stringify({
        code: $('planCode').value,
        nameAr: $('planNameAr').value,
        nameEn: $('planNameEn').value,
        priceMonthly: Number($('planPriceUsd').value),
        priceYer: Number($('planPriceYer').value),
        maxOffersPerMonth: Number($('planOffers').value),
        maxServices: Number($('planServices').value),
      }),
    });
    e.target.reset();
    showToast('تم إنشاء الباقة.');
    await loadAllData();
  } catch (err) {
    showToast(err.message, true);
  }
});

$('addAdForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/admin/ads', {
      method: 'POST',
      body: JSON.stringify({
        titleAr: $('adTitleAr').value,
        titleEn: $('adTitleEn').value,
        subtitleAr: $('adSubAr').value,
        targetCity: $('adCity').value || 'الكل',
      }),
    });
    e.target.reset();
    showToast('تم نشر الإعلان.');
    await loadAllData();
  } catch (err) {
    showToast(err.message, true);
  }
});

$('createRoleForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const permissionCodes = [...document.querySelectorAll('input[name="rolePerm"]:checked')].map((x) => x.value);
    await api('/admin/roles', {
      method: 'POST',
      body: JSON.stringify({
        code: $('roleCode').value,
        nameAr: $('roleNameAr').value,
        nameEn: $('roleNameEn').value,
        permissionCodes,
      }),
    });
    e.target.reset();
    showToast('تم إنشاء الدور الإداري.');
    await loadAllData();
  } catch (err) {
    showToast(err.message, true);
  }
});

$('createBackupBtn')?.addEventListener('click', async () => {
  try {
    const res = await api('/admin/backup', { method: 'POST', body: '{}' });
    showToast(`تم إنشاء النسخة الاحتياطية: ${res.data?.fileName || ''}`);
    await loadAllData();
  } catch (err) {
    showToast(err.message, true);
  }
});

if (accessToken) {
  $('loginView').classList.add('hidden');
  $('dashboardView').classList.remove('hidden');
  loadAllData().then(connectAdminRealtime);
}

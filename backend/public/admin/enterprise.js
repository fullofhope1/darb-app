/* DARB Enterprise Admin Portal Modules (Analytics, Users, Branches, Sub-Categories, Wallets, Coupons, Tickets, SOC) */
(function () {
  function getToken() {
    return localStorage.getItem('darb_admin_token') || sessionStorage.getItem('darb_admin_token') || '';
  }

  async function entApi(path, opts = {}) {
    const headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`/api/v1/admin/enterprise${path}`, Object.assign({}, opts, { headers }));
    return res.json();
  }

  function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  }

  function downloadCsv(type) {
    const token = getToken();
    fetch(`/api/v1/admin/enterprise/export/${type}`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.blob())
      .then((blob) => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `darb_${type}_report.csv`;
        a.click();
      });
  }

  function mountEnterpriseUI() {
    const nav = document.querySelector('.sidebar nav, .nav-list, #sidebar-nav, aside nav');
    const main = document.querySelector('main, .main-content, #main-content');
    if (!nav || !main || document.getElementById('ent-nav-injected')) return;

    // 1. Add Dark/Light Mode + Quick PDF Print toolbar to topbar
    const topbar = document.querySelector('.topbar, header');
    if (topbar && !document.getElementById('ent-topbar-tools')) {
      const bar = document.createElement('div');
      bar.id = 'ent-topbar-tools';
      bar.className = 'ent-toolbar';
      bar.innerHTML = `
        <button class="ent-btn secondary" id="ent-theme-toggle" type="button">🌙 الوضع الليلي</button>
        <button class="ent-btn info" id="ent-print-pdf" type="button">🖨️ طباعة تقرير PDF</button>
      `;
      topbar.appendChild(bar);
      bar.querySelector('#ent-theme-toggle').onclick = () => {
        document.body.classList.toggle('dark-mode');
        const isDark = document.body.classList.contains('dark-mode');
        bar.querySelector('#ent-theme-toggle').textContent = isDark ? '☀️ الوضع النهاري' : '🌙 الوضع الليلي';
      };
      bar.querySelector('#ent-print-pdf').onclick = () => window.print();
    }

    // 2. Inject Enterprise Sidebar Navigation Items
    const marker = document.createElement('div');
    marker.id = 'ent-nav-injected';
    marker.innerHTML = `
      <div class="ent-sidebar-group">التحليلات والإدارة الشاملة</div>
      <button class="nav-item ent-nav-btn" data-ent-tab="analytics" type="button">📊 التحليلات والتقارير</button>
      <button class="nav-item ent-nav-btn" data-ent-tab="users" type="button">👥 إدارة المستخدمين</button>
      <button class="nav-item ent-nav-btn" data-ent-tab="branches" type="button">🌍 الفروع والمحافظات</button>
      <button class="nav-item ent-nav-btn" data-ent-tab="subcategories" type="button">🗂️ الأقسام الفرعية</button>
      <div class="ent-sidebar-group">المالية والدعم والأمن SOC</div>
      <button class="nav-item ent-nav-btn" data-ent-tab="wallets" type="button">💳 المحافظ والمدفوعات</button>
      <button class="nav-item ent-nav-btn" data-ent-tab="coupons" type="button">🎟️ الكوبونات والباقات</button>
      <button class="nav-item ent-nav-btn" data-ent-tab="tickets" type="button">🎧 تذاكر الدعم الفني</button>
      <button class="nav-item ent-nav-btn" data-ent-tab="soc" type="button">🛡️ مركز العمليات الأمني SOC</button>
    `;
    nav.appendChild(marker);

    // 3. Create Enterprise Panel Container inside main
    let container = document.getElementById('ent-view-container');
    if (!container) {
      container = document.createElement('section');
      container.id = 'ent-view-container';
      container.style.display = 'none';
      main.appendChild(container);
    }

    // Hide enterprise view when any original tab is clicked
    nav.addEventListener('click', (ev) => {
      const orig = ev.target.closest('[data-section]');
      if (orig) {
        container.style.display = 'none';
        document.querySelectorAll('.ent-nav-btn').forEach((b) => b.classList.remove('active'));
      }
    });

    // Open enterprise tab on click
    marker.querySelectorAll('.ent-nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.section, .tab-panel, main > section').forEach((s) => {
          if (s.id !== 'ent-view-container') s.style.display = 'none';
        });
        document.querySelectorAll('.nav-item').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        container.style.display = 'block';
        renderTab(btn.dataset.entTab, container);
      });
    });
  }

  async function renderTab(tab, el) {
    el.innerHTML = '<div class="ent-card">جاري تحميل بيانات النظام...</div>';
    if (tab === 'analytics') return renderAnalytics(el);
    if (tab === 'users') return renderUsers(el);
    if (tab === 'branches') return renderBranches(el);
    if (tab === 'subcategories') return renderSubcategories(el);
    if (tab === 'wallets') return renderWallets(el);
    if (tab === 'coupons') return renderCoupons(el);
    if (tab === 'tickets') return renderTickets(el);
    if (tab === 'soc') return renderSoc(el);
  }

  async function renderAnalytics(el) {
    const res = await entApi('/analytics');
    const d = res.data || { usersByRole: [], reqsByStatus: [], threatsByType: [], counts: {} };
    const c = d.counts || {};
    const maxThreat = Math.max(1, ...(d.threatsByType || []).map((t) => t.count));
    const maxReq = Math.max(1, ...(d.reqsByStatus || []).map((r) => r.count));

    el.innerHTML = `
      <div class="ent-card">
        <h3>📊 لوحة التحليلات التنفيذية وتصدير التقارير
          <div class="ent-toolbar">
            <button class="ent-btn" id="exp-audit">⬇️ تقرير التدقيق الأمني CSV</button>
            <button class="ent-btn info" id="exp-users">⬇️ تقرير المستخدمين CSV</button>
            <button class="ent-btn gold" id="exp-tx">⬇️ تقرير المحافظ CSV</button>
          </div>
        </h3>
        <div class="ent-grid-4">
          <div class="ent-kpi"><div class="label">الفروع والمحافظات النشطة</div><div class="val">${c.branchCount ?? 0}</div></div>
          <div class="ent-kpi blue"><div class="label">الأقسام الفرعية المعتمدة</div><div class="val">${c.subCatCount ?? 0}</div></div>
          <div class="ent-kpi gold"><div class="label">إجمالي أرصدة المحافظ (ر.ي)</div><div class="val">${Number(c.totalWalletBalance || 0).toLocaleString()}</div></div>
          <div class="ent-kpi red"><div class="label">عناوين IP المحظورة (SOC)</div><div class="val">${c.blockedIps ?? 0}</div></div>
        </div>
        <div class="ent-grid-2">
          <div class="ent-card">
            <h3>توزيع الطلبات حسب الحالة</h3>
            ${(d.reqsByStatus || []).map((r) => `
              <div class="ent-bar-row">
                <div class="ent-bar-label">${esc(r.status)}</div>
                <div class="ent-bar-track"><div class="ent-bar-fill blue" style="width:${Math.round((r.count / maxReq) * 100)}%"></div></div>
                <strong>${r.count}</strong>
              </div>
            `).join('') || '<p>لا توجد بيانات بعد</p>'}
          </div>
          <div class="ent-card">
            <h3>خريطة الأحداث والتهديدات الأمنية</h3>
            ${(d.threatsByType || []).map((t) => `
              <div class="ent-bar-row">
                <div class="ent-bar-label">${esc(t.event_type)}</div>
                <div class="ent-bar-track"><div class="ent-bar-fill red" style="width:${Math.round((t.count / maxThreat) * 100)}%"></div></div>
                <strong>${t.count}</strong>
              </div>
            `).join('') || '<p>لا توجد تهديدات مسجلة</p>'}
          </div>
        </div>
      </div>
    `;
    el.querySelector('#exp-audit').onclick = () => downloadCsv('audit_logs');
    el.querySelector('#exp-users').onclick = () => downloadCsv('users');
    el.querySelector('#exp-tx').onclick = () => downloadCsv('transactions');
  }

  async function renderUsers(el) {
    const res = await entApi('/users');
    const users = res.data || [];
    el.innerHTML = `
      <div class="ent-card">
        <h3>👥 إدارة المستخدمين الشاملة (${users.length})</h3>
        <div class="table-wrap">
          <table>
            <thead><tr><th>الاسم</th><th>البريد</th><th>الدور</th><th>الرصيد (ر.ي)</th><th>MFA</th><th>الحالة</th><th>إجراءات</th></tr></thead>
            <tbody>
              ${users.map((u) => `
                <tr>
                  <td><strong>${esc(u.full_name)}</strong></td>
                  <td>${esc(u.email)}</td>
                  <td><span class="ent-badge blue">${esc(u.role)}</span></td>
                  <td>${Number(u.wallet_balance || 0).toLocaleString()}</td>
                  <td>${u.mfa_enabled ? '<span class="ent-badge green">مفعّل</span>' : '<span class="ent-badge amber">غير مفعّل</span>'}</td>
                  <td>${u.is_active ? '<span class="ent-badge green">نشط</span>' : '<span class="ent-badge red">مجمّد</span>'}</td>
                  <td>
                    <button class="ent-btn ${u.is_active ? 'danger' : ''}" data-toggle-user="${esc(u.id)}" data-active="${u.is_active ? '0' : '1'}">${u.is_active ? 'تجميد' : 'تنشيط'}</button>
                    <button class="ent-btn secondary" data-force-logout="${esc(u.id)}">إنهاء الجلسات</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
    el.querySelectorAll('[data-toggle-user]').forEach((b) => {
      b.onclick = async () => {
        await entApi(`/users/${b.dataset.toggleUser}/status`, { method: 'PATCH', body: JSON.stringify({ isActive: b.dataset.active === '1' }) });
        renderUsers(el);
      };
    });
    el.querySelectorAll('[data-force-logout]').forEach((b) => {
      b.onclick = async () => {
        await entApi(`/soc/force-logout/${b.dataset.forceLogout}`, { method: 'POST' });
        alert('تم إنهاء كافة جلسات المستخدم فوراً وتسجيل الإجراء في SOC.');
      };
    });
  }

  async function renderBranches(el) {
    const res = await entApi('/branches');
    const branches = res.data || [];
    el.innerHTML = `
      <div class="ent-card">
        <h3>🌍 إدارة الفروع والمحافظات والمناطق (${branches.length})</h3>
        <form id="ent-branch-form" class="ent-form-row">
          <input id="br-name" placeholder="اسم الفرع / المحافظة" required />
          <input id="br-code" placeholder="الرمز (مثلاً IBB)" required />
          <input id="br-mgr" placeholder="مدير الفرع" />
          <input id="br-dist" placeholder="الأحياء/المناطق مفصولة بفاصلة" />
          <button class="ent-btn" type="submit">+ إضافة فرع جديد</button>
        </form>
        <div class="table-wrap">
          <table>
            <thead><tr><th>الفرع</th><th>الرمز</th><th>مدير الفرع</th><th>المناطق والأحياء</th><th>إجراء</th></tr></thead>
            <tbody>
              ${branches.map((b) => `
                <tr>
                  <td><strong>${esc(b.name_ar)}</strong></td>
                  <td><span class="ent-badge blue">${esc(b.city_code)}</span></td>
                  <td>${esc(b.manager_name)}</td>
                  <td>${(b.districts || []).map((d) => `<span class="ent-badge green" style="margin:2px">${esc(d)}</span>`).join('')}</td>
                  <td><button class="ent-btn danger" data-del-br="${esc(b.id)}">حذف</button></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
    el.querySelector('#ent-branch-form').onsubmit = async (e) => {
      e.preventDefault();
      await entApi('/branches', {
        method: 'POST',
        body: JSON.stringify({
          nameAr: el.querySelector('#br-name').value,
          cityCode: el.querySelector('#br-code').value,
          managerName: el.querySelector('#br-mgr').value,
          districts: el.querySelector('#br-dist').value,
        }),
      });
      renderBranches(el);
    };
    el.querySelectorAll('[data-del-br]').forEach((b) => {
      b.onclick = async () => { await entApi(`/branches/${b.dataset.delBr}`, { method: 'DELETE' }); renderBranches(el); };
    });
  }

  async function renderSubcategories(el) {
    const [subRes, catRes] = await Promise.all([
      entApi('/subcategories'),
      fetch('/api/v1/categories').then((r) => r.json()),
    ]);
    const subs = subRes.data || [];
    const cats = catRes.data || [];
    el.innerHTML = `
      <div class="ent-card">
        <h3>🗂️ إدارة الأقسام الفرعية (${subs.length})</h3>
        <form id="ent-sub-form" class="ent-form-row">
          <select id="sub-cat" required>${cats.map((c) => `<option value="${esc(c.id)}">${esc(c.name_ar || c.name)}</option>`).join('')}</select>
          <input id="sub-name" placeholder="اسم القسم الفرعي" required />
          <input id="sub-desc" placeholder="وصف مختصر" />
          <button class="ent-btn" type="submit">+ إضافة قسم فرعي</button>
        </form>
        <div class="table-wrap">
          <table>
            <thead><tr><th>القسم الفرعي</th><th>القسم الرئيسي</th><th>الوصف</th><th>إجراء</th></tr></thead>
            <tbody>
              ${subs.map((s) => `
                <tr>
                  <td><strong>${esc(s.name_ar)}</strong></td>
                  <td><span class="ent-badge blue">${esc(s.category_name || s.category_id)}</span></td>
                  <td>${esc(s.description)}</td>
                  <td><button class="ent-btn danger" data-del-sub="${esc(s.id)}">حذف</button></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
    el.querySelector('#ent-sub-form').onsubmit = async (e) => {
      e.preventDefault();
      await entApi('/subcategories', {
        method: 'POST',
        body: JSON.stringify({
          categoryId: el.querySelector('#sub-cat').value,
          nameAr: el.querySelector('#sub-name').value,
          description: el.querySelector('#sub-desc').value,
        }),
      });
      renderSubcategories(el);
    };
    el.querySelectorAll('[data-del-sub]').forEach((b) => {
      b.onclick = async () => { await entApi(`/subcategories/${b.dataset.delSub}`, { method: 'DELETE' }); renderSubcategories(el); };
    });
  }

  async function renderWallets(el) {
    const res = await entApi('/wallets');
    const { wallets = [], transactions = [] } = res.data || {};
    el.innerHTML = `
      <div class="ent-card">
        <h3>💳 طلبات السحب والإيداع وحركات المحافظ (${transactions.length})</h3>
        <div class="table-wrap">
          <table>
            <thead><tr><th>المستخدم</th><th>النوع</th><th>المبلغ (ر.ي)</th><th>المرجع</th><th>الحالة</th><th>إجراء</th></tr></thead>
            <tbody>
              ${transactions.map((t) => `
                <tr>
                  <td>${esc(t.full_name)}</td>
                  <td><span class="ent-badge blue">${esc(t.type)}</span></td>
                  <td><strong>${Number(t.amount_yer).toLocaleString()}</strong></td>
                  <td>${esc(t.reference_note)}</td>
                  <td><span class="ent-badge ${t.status === 'completed' ? 'green' : t.status === 'pending' ? 'amber' : 'red'}">${esc(t.status)}</span></td>
                  <td>
                    ${t.status === 'pending' ? `
                      <button class="ent-btn" data-tx-ok="${esc(t.id)}">اعتماد</button>
                      <button class="ent-btn danger" data-tx-no="${esc(t.id)}">رفض</button>
                    ` : '—'}
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
      <div class="ent-card">
        <h3>أرصدة المحافظ الإلكترونية (${wallets.length})</h3>
        <div class="table-wrap">
          <table>
            <thead><tr><th>المستخدم</th><th>الدور</th><th>الرصيد المتاح (ر.ي)</th><th>الرصيد المجمّد</th></tr></thead>
            <tbody>
              ${wallets.map((w) => `<tr><td>${esc(w.full_name)}</td><td>${esc(w.role)}</td><td><strong>${Number(w.balance_yer).toLocaleString()}</strong></td><td>${Number(w.frozen_yer).toLocaleString()}</td></tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
    el.querySelectorAll('[data-tx-ok]').forEach((b) => {
      b.onclick = async () => { await entApi(`/wallets/transactions/${b.dataset.txOk}/review`, { method: 'POST', body: JSON.stringify({ decision: 'approved' }) }); renderWallets(el); };
    });
    el.querySelectorAll('[data-tx-no]').forEach((b) => {
      b.onclick = async () => { await entApi(`/wallets/transactions/${b.dataset.txNo}/review`, { method: 'POST', body: JSON.stringify({ decision: 'rejected' }) }); renderWallets(el); };
    });
  }

  async function renderCoupons(el) {
    const [cRes, pRes] = await Promise.all([entApi('/coupons'), entApi('/plans')]);
    const coupons = cRes.data || [];
    const plans = pRes.data || [];
    el.innerHTML = `
      <div class="ent-card">
        <h3>🏆 باقات الاشتراك المعتمدة للمزودين (${plans.length})</h3>
        <div class="ent-grid-4">
          ${plans.map((p) => `
            <div class="ent-kpi ${p.badge_included ? 'gold' : ''}">
              <div class="label">${esc(p.name_ar)}</div>
              <div class="val">${Number(p.price_yer).toLocaleString()} ر.ي</div>
              <div style="font-size:12px;margin-top:8px;opacity:0.9">${(p.features || []).join(' • ')}</div>
            </div>
          `).join('')}
        </div>
      </div>
      <div class="ent-card">
        <h3>🎟️ كوبونات الخصم الترويجية (${coupons.length})</h3>
        <form id="ent-cpn-form" class="ent-form-row">
          <input id="cpn-code" placeholder="رمز الكوبون (مثلاً EID2026)" required />
          <input id="cpn-pct" type="number" min="5" max="90" value="20" placeholder="نسبة الخصم %" required />
          <input id="cpn-max" type="number" value="100" placeholder="الحد الأقصى" />
          <button class="ent-btn" type="submit">+ إنشاء كوبون</button>
        </form>
        <div class="table-wrap">
          <table>
            <thead><tr><th>الرمز</th><th>الخصم</th><th>الاستخدام</th><th>ينتهي في</th></tr></thead>
            <tbody>
              ${coupons.map((c) => `<tr><td><strong>${esc(c.code)}</strong></td><td><span class="ent-badge green">${c.discount_percent}%</span></td><td>${c.used_count} / ${c.max_uses}</td><td>${esc(c.expires_at)}</td></tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
    el.querySelector('#ent-cpn-form').onsubmit = async (e) => {
      e.preventDefault();
      await entApi('/coupons', {
        method: 'POST',
        body: JSON.stringify({
          code: el.querySelector('#cpn-code').value,
          discountPercent: Number(el.querySelector('#cpn-pct').value),
          maxUses: Number(el.querySelector('#cpn-max').value),
        }),
      });
      renderCoupons(el);
    };
  }

  async function renderTickets(el) {
    const res = await entApi('/tickets');
    const tickets = res.data || [];
    el.innerHTML = `
      <div class="ent-card">
        <h3>🎧 مركز تذاكر الدعم الفني (${tickets.length})</h3>
        <div class="table-wrap">
          <table>
            <thead><tr><th>الرقم</th><th>المستخدم</th><th>الموضوع</th><th>الأولوية</th><th>الحالة</th><th>الرد والإغلاق</th></tr></thead>
            <tbody>
              ${tickets.map((t) => `
                <tr>
                  <td><strong>${esc(t.id)}</strong></td>
                  <td>${esc(t.full_name)}</td>
                  <td><div><strong>${esc(t.subject)}</strong></div><div style="font-size:12px;opacity:0.8">${esc(t.message)}</div></td>
                  <td><span class="ent-badge ${t.priority === 'high' ? 'red' : 'amber'}">${esc(t.priority)}</span></td>
                  <td><span class="ent-badge ${t.status === 'open' ? 'amber' : 'green'}">${esc(t.status)}</span></td>
                  <td>
                    ${t.status === 'open'
                      ? `<button class="ent-btn" data-reply-tkt="${esc(t.id)}">رد وحل التذكرة</button>`
                      : `<span style="font-size:12px">${esc(t.admin_reply)}</span>`}
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
    el.querySelectorAll('[data-reply-tkt]').forEach((b) => {
      b.onclick = async () => {
        const reply = prompt('أدخل رد فريق الدعم الفني للمستخدم:', 'تمت معالجة طلبك بنجاح، شكراً لتواصلك مع دعم منصة درب.');
        if (!reply) return;
        await entApi(`/tickets/${b.dataset.replyTkt}/reply`, { method: 'POST', body: JSON.stringify({ adminReply: reply, status: 'resolved' }) });
        renderTickets(el);
      };
    });
  }

  async function renderSoc(el) {
    const res = await entApi('/soc/overview');
    const d = res.data || { securityScore: 99, activeSessions: 0, blacklist: [], recentAlerts: [] };
    el.innerHTML = `
      <div class="ent-grid-4">
        <div class="ent-kpi"><div class="label">مؤشر الأمان السحابي (Security Score)</div><div class="val">${d.securityScore} / 100</div></div>
        <div class="ent-kpi blue"><div class="label">الجلسات النشطة الموثقة</div><div class="val">${d.activeSessions}</div></div>
        <div class="ent-kpi red"><div class="label">عناوين IP المحظورة</div><div class="val">${(d.blacklist || []).length}</div></div>
        <div class="ent-kpi gold"><div class="label">التنبيهات الأمنية الأخيرة</div><div class="val">${(d.recentAlerts || []).length}</div></div>
      </div>
      <div class="ent-grid-2">
        <div class="ent-card">
          <h3>🛡️ حظر عناوين IP المهاجمة (WAF / IP Blacklist)</h3>
          <form id="ent-ip-form" class="ent-form-row">
            <input id="soc-ip" placeholder="عنوان IP (مثلاً 192.168.1.99)" required />
            <input id="soc-reason" placeholder="سبب الحظر" required />
            <button class="ent-btn danger" type="submit">حظر IP فوراً</button>
          </form>
          <div class="table-wrap">
            <table>
              <thead><tr><th>عنوان IP</th><th>السبب</th><th>بواسطة</th><th>إجراء</th></tr></thead>
              <tbody>
                ${(d.blacklist || []).map((b) => `
                  <tr>
                    <td><strong>${esc(b.ip_address)}</strong></td>
                    <td>${esc(b.reason)}</td>
                    <td><span class="ent-badge red">${esc(b.blocked_by)}</span></td>
                    <td><button class="ent-btn secondary" data-unblock="${esc(b.id)}">فك الحظر</button></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
        <div class="ent-card">
          <h3>📢 بث إشعار جماعي فوري (Broadcast Push)</h3>
          <form id="ent-brd-form" style="display:flex;flex-direction:column;gap:10px">
            <input id="brd-title" placeholder="عنوان الإشعار (مثلاً: تحديث أمني جديد)" required style="padding:9px;border-radius:8px;border:1px solid #d1d5db" />
            <textarea id="brd-body" rows="3" placeholder="نص الرسالة للمستخدمين..." required style="padding:9px;border-radius:8px;border:1px solid #d1d5db"></textarea>
            <select id="brd-role" style="padding:9px;border-radius:8px;border:1px solid #d1d5db">
              <option value="all">جميع المستخدمين (عملاء + مزودين)</option>
              <option value="requester">العملاء فقط</option>
              <option value="provider">مقدمو الخدمات فقط</option>
            </select>
            <button class="ent-btn info" type="submit">إرسال الإشعار الجماعي الآن</button>
          </form>
        </div>
      </div>
    `;
    el.querySelector('#ent-ip-form').onsubmit = async (e) => {
      e.preventDefault();
      await entApi('/soc/block-ip', { method: 'POST', body: JSON.stringify({ ipAddress: el.querySelector('#soc-ip').value, reason: el.querySelector('#soc-reason').value }) });
      renderSoc(el);
    };
    el.querySelectorAll('[data-unblock]').forEach((b) => {
      b.onclick = async () => { await entApi(`/soc/block-ip/${b.dataset.unblock}`, { method: 'DELETE' }); renderSoc(el); };
    });
    el.querySelector('#ent-brd-form').onsubmit = async (e) => {
      e.preventDefault();
      const r = await entApi('/broadcast', {
        method: 'POST',
        body: JSON.stringify({
          title: el.querySelector('#brd-title').value,
          body: el.querySelector('#brd-body').value,
          targetRole: el.querySelector('#brd-role').value,
        }),
      });
      alert(`تم إرسال الإشعار الجماعي بنجاح إلى ${r.data?.sentCount || 0} مستخدم.`);
      e.target.reset();
    };
  }

  // Mount when DOM is ready and re-check after login
  document.addEventListener('DOMContentLoaded', () => {
    mountEnterpriseUI();
    setTimeout(mountEnterpriseUI, 1000);
  });
})();

const crypto = require('node:crypto');

function hasColumn(db, tableName, colName) {
  const cols = db.prepare(`PRAGMA table_info(${tableName})`).all();
  return cols.some((c) => c.name === colName);
}

function ensureColumn(db, tableName, colName, colDef) {
  if (!hasColumn(db, tableName, colName)) {
    db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${colName} ${colDef}`);
  }
}

function withTransaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch (_) {}
    throw err;
  }
}

function upgradeServiceRequestsCheckConstraintIfNeeded(db) {
  const row = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'service_requests'")
    .get();
  if (!row || (row.sql && row.sql.includes("'disputed'") && row.sql.includes("'accepted'"))) {
    return;
  }
  db.exec('PRAGMA foreign_keys = OFF');
  try {
    db.exec(`
      CREATE TABLE service_requests_v2 (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        requester_id INTEGER NOT NULL,
        category_id INTEGER NOT NULL,
        service_id INTEGER,
        assigned_provider_id INTEGER,
        title TEXT NOT NULL,
        details_encrypted TEXT NOT NULL,
        address_encrypted TEXT NOT NULL,
        country TEXT NOT NULL DEFAULT 'اليمن',
        governorate TEXT NOT NULL DEFAULT 'صنعاء',
        district TEXT NOT NULL DEFAULT 'السبعين',
        city TEXT NOT NULL DEFAULT 'صنعاء',
        latitude REAL,
        longitude REAL,
        preferred_date TEXT NOT NULL,
        booking_slot TEXT DEFAULT '',
        pricing_type TEXT NOT NULL DEFAULT 'negotiable' CHECK(pricing_type IN ('fixed', 'negotiable', 'inspection', 'scheduled')),
        currency TEXT NOT NULL DEFAULT 'USD' CHECK(currency IN ('YER', 'SAR', 'USD')),
        delivery_mode TEXT NOT NULL DEFAULT 'onsite' CHECK(delivery_mode IN ('remote', 'onsite')),
        budget REAL DEFAULT 0,
        agreed_price REAL DEFAULT 0,
        agreed_duration TEXT DEFAULT '',
        delivery_note TEXT DEFAULT '',
        cancel_reason TEXT DEFAULT '',
        cancelled_by_id INTEGER,
        status TEXT NOT NULL DEFAULT 'open'
          CHECK(status IN ('open', 'accepted', 'in_progress', 'submitted', 'completed', 'disputed', 'cancelled')),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (requester_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT,
        FOREIGN KEY (service_id) REFERENCES services(id) ON DELETE SET NULL,
        FOREIGN KEY (assigned_provider_id) REFERENCES users(id) ON DELETE SET NULL
      );

      INSERT INTO service_requests_v2 (
        id, requester_id, category_id, service_id, assigned_provider_id, title,
        details_encrypted, address_encrypted, country, governorate, district, city,
        latitude, longitude, preferred_date, booking_slot, pricing_type,
        budget, agreed_price, agreed_duration, delivery_note, status, created_at, updated_at
      )
      SELECT
        id, requester_id, category_id, service_id, assigned_provider_id, title,
        details_encrypted, address_encrypted, country, governorate, district, city,
        latitude, longitude, preferred_date, booking_slot, pricing_type,
        budget, agreed_price, agreed_duration, delivery_note, status, created_at, updated_at
      FROM service_requests;

      DROP TABLE service_requests;
      ALTER TABLE service_requests_v2 RENAME TO service_requests;
    `);
  } finally {
    db.exec('PRAGMA foreign_keys = ON');
  }
}

function upgradeMessagesTableIfNeeded(db) {
  const row = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'messages'")
    .get();
  if (!row || (row.sql && row.sql.includes("'file'") && row.sql.includes("'image'"))) {
    // Also ensure conversation_messages supports 'image'
    const cRow = db
      .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'conversation_messages'")
      .get();
    if (cRow && cRow.sql && !cRow.sql.includes("'image'")) {
      db.exec('PRAGMA foreign_keys = OFF');
      try {
        db.exec(`
          CREATE TABLE conversation_messages_v2 (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            conversation_id INTEGER NOT NULL,
            sender_id INTEGER NOT NULL,
            msg_type TEXT NOT NULL DEFAULT 'text' CHECK(msg_type IN ('text', 'location', 'file', 'image')),
            content_encrypted TEXT NOT NULL,
            latitude REAL,
            longitude REAL,
            media_file_id INTEGER,
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
            FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
            FOREIGN KEY (media_file_id) REFERENCES media_files(id) ON DELETE SET NULL
          );
          INSERT INTO conversation_messages_v2 SELECT id, conversation_id, sender_id, msg_type, content_encrypted, latitude, longitude, media_file_id, created_at FROM conversation_messages;
          DROP TABLE conversation_messages;
          ALTER TABLE conversation_messages_v2 RENAME TO conversation_messages;
        `);
      } finally {
        db.exec('PRAGMA foreign_keys = ON');
      }
    }
    return;
  }

  db.exec('PRAGMA foreign_keys = OFF');
  try {
    db.exec(`
      CREATE TABLE messages_v2 (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        request_id INTEGER NOT NULL,
        sender_id INTEGER NOT NULL,
        msg_type TEXT NOT NULL DEFAULT 'text' CHECK(msg_type IN ('text', 'location', 'file', 'image')),
        content_encrypted TEXT NOT NULL,
        latitude REAL,
        longitude REAL,
        media_file_id INTEGER,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (request_id) REFERENCES service_requests(id) ON DELETE CASCADE,
        FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE
      );
      INSERT INTO messages_v2 (id, request_id, sender_id, msg_type, content_encrypted, latitude, longitude, created_at)
      SELECT id, request_id, sender_id, msg_type, content_encrypted, latitude, longitude, created_at FROM messages;
      DROP TABLE messages;
      ALTER TABLE messages_v2 RENAME TO messages;
    `);
  } finally {
    db.exec('PRAGMA foreign_keys = ON');
  }
}

function applySchemaV2(db) {
  // 1. Extend existing core tables cleanly without breaking compatibility
  ensureColumn(db, 'users', 'blue_badge_status', "TEXT NOT NULL DEFAULT 'none'");
  ensureColumn(db, 'users', 'blue_badge_expires_at', 'TEXT');
  ensureColumn(db, 'users', 'commitment_score', 'INTEGER NOT NULL DEFAULT 100');
  ensureColumn(db, 'users', 'completed_orders_count', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'users', 'work_mode', "TEXT NOT NULL DEFAULT 'both'");
  ensureColumn(db, 'users', 'experience_years', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn(db, 'users', 'referral_code', "TEXT DEFAULT ''");
  ensureColumn(db, 'users', 'referred_by_user_id', 'INTEGER');
  ensureColumn(db, 'users', 'suspension_until', 'TEXT');

  ensureColumn(db, 'categories', 'supports_remote', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn(db, 'categories', 'supports_onsite', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn(db, 'categories', 'requires_service_approval', 'INTEGER NOT NULL DEFAULT 0');

  ensureColumn(db, 'services', 'currency', "TEXT NOT NULL DEFAULT 'USD'");
  ensureColumn(db, 'services', 'delivery_mode', "TEXT NOT NULL DEFAULT 'both'");
  ensureColumn(db, 'services', 'moderation_status', "TEXT NOT NULL DEFAULT 'approved'");

  upgradeServiceRequestsCheckConstraintIfNeeded(db);
  ensureColumn(db, 'service_requests', 'currency', "TEXT NOT NULL DEFAULT 'USD'");
  ensureColumn(db, 'service_requests', 'delivery_mode', "TEXT NOT NULL DEFAULT 'onsite'");
  ensureColumn(db, 'service_requests', 'cancel_reason', "TEXT DEFAULT ''");
  ensureColumn(db, 'service_requests', 'cancelled_by_id', 'INTEGER');

  upgradeMessagesTableIfNeeded(db);
  ensureColumn(db, 'messages', 'media_file_id', 'INTEGER');

  ensureColumn(db, 'request_offers', 'currency', "TEXT NOT NULL DEFAULT 'USD'");

  ensureColumn(db, 'subscription_plans', 'price_yer', 'REAL NOT NULL DEFAULT 0');
  ensureColumn(db, 'subscription_plans', 'price_sar', 'REAL NOT NULL DEFAULT 0');
  ensureColumn(db, 'subscription_plans', 'billing_cycle', "TEXT NOT NULL DEFAULT 'monthly'");

  ensureColumn(db, 'disputes', 'decision_action', "TEXT DEFAULT ''");
  ensureColumn(db, 'disputes', 'penalty_points', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'disputes', 'resolved_by_id', 'INTEGER');

  // 2. Create DDD Schema v2 tables
  db.exec(`
    CREATE TABLE IF NOT EXISTS roles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name_ar TEXT NOT NULL,
      name_en TEXT NOT NULL,
      is_system INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS permissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      description_ar TEXT NOT NULL,
      description_en TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS role_permissions (
      role_id INTEGER NOT NULL,
      permission_id INTEGER NOT NULL,
      PRIMARY KEY (role_id, permission_id),
      FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
      FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS user_roles (
      user_id INTEGER NOT NULL,
      role_id INTEGER NOT NULL,
      assigned_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, role_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS media_files (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL,
      purpose TEXT NOT NULL CHECK(purpose IN (
        'kyc_doc', 'portfolio', 'receipt', 'request_attachment', 'delivery_file', 'dispute_evidence'
      )),
      original_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      storage_key TEXT NOT NULL UNIQUE,
      is_public INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS provider_portfolio_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      provider_id INTEGER NOT NULL,
      category_id INTEGER,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      external_url TEXT DEFAULT '',
      media_file_id INTEGER,
      completed_label TEXT DEFAULT '',
      is_approved INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (provider_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL,
      FOREIGN KEY (media_file_id) REFERENCES media_files(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS favorites (
      user_id INTEGER NOT NULL,
      target_type TEXT NOT NULL CHECK(target_type IN ('provider', 'service')),
      target_id INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, target_type, target_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS category_relations (
      category_id INTEGER NOT NULL,
      related_category_id INTEGER NOT NULL,
      PRIMARY KEY (category_id, related_category_id),
      FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE,
      FOREIGN KEY (related_category_id) REFERENCES categories(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS category_proposals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      proposed_by_id INTEGER NOT NULL,
      name_ar TEXT NOT NULL,
      name_en TEXT DEFAULT '',
      description TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'merged', 'rejected')),
      target_category_id INTEGER,
      admin_note TEXT DEFAULT '',
      reviewed_by_id INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (proposed_by_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (target_category_id) REFERENCES categories(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS conversations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      context_type TEXT NOT NULL CHECK(context_type IN ('inquiry', 'request')),
      request_id INTEGER UNIQUE,
      service_id INTEGER,
      client_id INTEGER NOT NULL,
      provider_id INTEGER NOT NULL,
      is_agreed INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (request_id) REFERENCES service_requests(id) ON DELETE CASCADE,
      FOREIGN KEY (service_id) REFERENCES services(id) ON DELETE SET NULL,
      FOREIGN KEY (client_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (provider_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS conversation_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation_id INTEGER NOT NULL,
      sender_id INTEGER NOT NULL,
      msg_type TEXT NOT NULL DEFAULT 'text' CHECK(msg_type IN ('text', 'location', 'file', 'image')),
      content_encrypted TEXT NOT NULL,
      latitude REAL,
      longitude REAL,
      media_file_id INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
      FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (media_file_id) REFERENCES media_files(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS user_blocks (
      blocker_id INTEGER NOT NULL,
      blocked_id INTEGER NOT NULL,
      reason TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (blocker_id, blocked_id),
      FOREIGN KEY (blocker_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (blocked_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS platform_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS coupons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      discount_type TEXT NOT NULL CHECK(discount_type IN ('percent', 'fixed')),
      discount_value REAL NOT NULL CHECK(discount_value > 0),
      currency TEXT DEFAULT 'YER',
      applies_to TEXT NOT NULL DEFAULT 'all' CHECK(applies_to IN ('all', 'subscription', 'blue_badge', 'ad')),
      max_uses INTEGER NOT NULL DEFAULT 100,
      used_count INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS payment_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      purpose TEXT NOT NULL CHECK(purpose IN ('subscription', 'blue_badge', 'ad')),
      target_id INTEGER,
      amount REAL NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'YER' CHECK(currency IN ('YER', 'SAR', 'USD')),
      discount_amount REAL NOT NULL DEFAULT 0,
      coupon_id INTEGER,
      payment_method TEXT NOT NULL DEFAULT 'manual_transfer'
        CHECK(payment_method IN ('manual_transfer', 'onecash_api', 'jawali_api', 'kuraimi_api', 'free_promo')),
      payment_ref TEXT DEFAULT '',
      receipt_media_id INTEGER,
      idempotency_key TEXT UNIQUE,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected', 'completed')),
      reviewed_by_id INTEGER,
      review_note TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (coupon_id) REFERENCES coupons(id) ON DELETE SET NULL,
      FOREIGN KEY (receipt_media_id) REFERENCES media_files(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS coupon_redemptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      coupon_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      payment_id INTEGER,
      discount_applied REAL NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(coupon_id, user_id),
      FOREIGN KEY (coupon_id) REFERENCES coupons(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (payment_id) REFERENCES payment_transactions(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS referrals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      referrer_id INTEGER NOT NULL,
      referred_id INTEGER NOT NULL UNIQUE,
      referral_code TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'qualified', 'rewarded')),
      reward_type TEXT DEFAULT 'bonus_days',
      reward_value REAL DEFAULT 15,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (referrer_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (referred_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS blue_badge_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      payment_id INTEGER,
      notes TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected')),
      reviewed_by_id INTEGER,
      decision_note TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (payment_id) REFERENCES payment_transactions(id) ON DELETE SET NULL
    );
  `);
}

function seedV2Data(db) {
  // 1. Seed Platform Policy Settings (defaults to Phase 1 LAUNCH_FREE)
  const insertSetting = db.prepare(`
    INSERT OR IGNORE INTO platform_settings (key, value) VALUES (?, ?)
  `);
  const defaultSettings = [
    ['monetization_phase', 'LAUNCH_FREE'],
    ['blue_badge_fee_yer', '500'],
    ['blue_badge_fee_usd', '1'],
    ['blue_badge_fee_sar', '4'],
    ['subscription_monthly_yer', '500'],
    ['subscription_monthly_usd', '1'],
    ['require_service_moderation', 'false'],
    ['free_launch_ends_at', '2027-06-01'],
    [
      'local_payment_accounts',
      JSON.stringify([
        { method: 'kuraimi', labelAr: 'بنك الكريمي (حساب المنصة التجريبي)', labelEn: 'Kuraimi Bank (Demo)', accountNo: '3000-DARB-DEMO' },
        { method: 'onecash', labelAr: 'محفظة ون كاش', labelEn: 'OneCash Wallet', accountNo: '770000999' },
        { method: 'jawali', labelAr: 'محفظة جوالي', labelEn: 'Jawali Wallet', accountNo: '770000888' },
      ]),
    ],
  ];
  for (const [k, v] of defaultSettings) {
    insertSetting.run(k, v);
  }

  // 2. Seed RBAC Permissions & Roles
  const perms = [
    ['kyc.review', 'مراجعة واعتماد انضمام المزودين والوثائق', 'Review provider onboarding & KYC'],
    ['badge.review', 'إدارة ومنح/سحب الشارة الزرقاء ✓', 'Manage & grant/revoke Blue Badge'],
    ['catalog.manage', 'إدارة الأقسام، العلاقات، ومقترحات الأقسام', 'Manage categories & proposals'],
    ['moderation.manage', 'اعتماد وإيقاف الخدمات والمحتوى', 'Moderate published services'],
    ['finance.manage', 'إدارة الاشتراكات، الإيصالات، الكوبونات والإحالات', 'Manage billing, coupons & referrals'],
    ['disputes.resolve', 'الفصل في النزاعات والبلاغات والعقوبات', 'Resolve disputes & impose sanctions'],
    ['users.manage', 'تفعيل وتعطيل حسابات المستخدمين', 'Activate/suspend user accounts'],
    ['roles.manage', 'إدارة الأدوار والصلاحيات الإدارية', 'Manage admin RBAC roles'],
    ['settings.manage', 'تبديل مراحل الربح وإعدادات المنصة', 'Switch platform monetization phase'],
    ['security.view', 'مراجعة سجلات الأمان والتدقيق', 'View security audit logs'],
  ];
  const insertPerm = db.prepare('INSERT OR IGNORE INTO permissions (code, description_ar, description_en) VALUES (?, ?, ?)');
  for (const p of perms) insertPerm.run(p[0], p[1], p[2]);

  const roles = [
    ['super_admin', 'مدير عام النظام', 'Super Admin'],
    ['kyc_officer', 'مسؤول التوثيق والاعتماد', 'KYC & Verification Officer'],
    ['content_moderator', 'مراقب الأقسام والخدمات', 'Catalog & Content Moderator'],
    ['finance_officer', 'مسؤول المالية والاشتراكات', 'Finance & Monetization Officer'],
    ['dispute_judge', 'محكّم النزاعات والبلاغات', 'Dispute Resolution Officer'],
  ];
  const insertRole = db.prepare('INSERT OR IGNORE INTO roles (code, name_ar, name_en) VALUES (?, ?, ?)');
  for (const r of roles) insertRole.run(r[0], r[1], r[2]);

  const roleMap = {
    super_admin: perms.map((p) => p[0]),
    kyc_officer: ['kyc.review', 'badge.review'],
    content_moderator: ['catalog.manage', 'moderation.manage'],
    finance_officer: ['finance.manage', 'badge.review'],
    dispute_judge: ['disputes.resolve', 'users.manage'],
  };
  const linkRolePerm = db.prepare('INSERT OR IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)');
  for (const [rCode, pCodes] of Object.entries(roleMap)) {
    const roleRow = db.prepare('SELECT id FROM roles WHERE code = ?').get(rCode);
    if (!roleRow) continue;
    for (const pCode of pCodes) {
      const permRow = db.prepare('SELECT id FROM permissions WHERE code = ?').get(pCode);
      if (permRow) linkRolePerm.run(roleRow.id, permRow.id);
    }
  }

  // Assign super_admin role to existing role='admin' users
  const superRole = db.prepare("SELECT id FROM roles WHERE code = 'super_admin'").get();
  if (superRole) {
    const admins = db.prepare("SELECT id FROM users WHERE role = 'admin'").all();
    const linkUserRole = db.prepare('INSERT OR IGNORE INTO user_roles (user_id, role_id) VALUES (?, ?)');
    for (const a of admins) linkUserRole.run(a.id, superRole.id);
  }

  // 3. Assign unique referral codes to all users lacking one (Blue Badge starts as 'none' in Phase 1)
  const usersWithoutRef = db.prepare("SELECT id FROM users WHERE referral_code IS NULL OR referral_code = ''").all();
  const updUser = db.prepare('UPDATE users SET referral_code = ? WHERE id = ?');
  for (const u of usersWithoutRef) {
    const refCode = `DARB${u.id}${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    updUser.run(refCode, u.id);
  }

  // 4. Update Subscription Plans with Yemeni Rial + USD + Annual option
  db.prepare(`UPDATE subscription_plans SET price_yer = 0, price_sar = 0, billing_cycle = 'monthly' WHERE code = 'free'`).run();
  db.prepare(`UPDATE subscription_plans SET price_yer = 500, price_monthly = 1, price_sar = 4, billing_cycle = 'monthly' WHERE code = 'pro'`).run();
  db.prepare(`UPDATE subscription_plans SET price_yer = 2500, price_monthly = 5, price_sar = 20, billing_cycle = 'monthly' WHERE code = 'gold'`).run();
  db.prepare(`
    INSERT OR IGNORE INTO subscription_plans (code, name_ar, name_en, price_monthly, price_yer, price_sar, billing_cycle, max_offers_per_month, max_services, featured_priority, description_ar, description_en)
    VALUES ('annual_pro', 'الباقة السنوية للمحترفين', 'Annual Pro Plan', 10, 5000, 38, 'annual', 999, 50, 2, 'اشتراك سنوي كامل بتوفير شهرين وأولوية ظهور.', 'Full annual subscription with 2 months free.')
  `).run();

  // 5. Seed Sample Portfolio Items for seeded providers (for Path A Profile browsing)
  const existingPortfolio = db.prepare('SELECT COUNT(*) AS c FROM provider_portfolio_items').get().c;
  if (existingPortfolio === 0) {
    const khaled = db.prepare("SELECT id FROM users WHERE email = 'khaled@darb.local'").get();
    const tech = db.prepare("SELECT id FROM users WHERE email = 'tech@darb.local'").get();
    const sara = db.prepare("SELECT id FROM users WHERE email = 'sara@darb.local'").get();
    const insPort = db.prepare(`
      INSERT INTO provider_portfolio_items (provider_id, title, description, completed_label)
      VALUES (?, ?, ?, ?)
    `);
    if (khaled) {
      insPort.run(khaled.id, 'تأمين شبكة شركة تجارية + كاميرات IP', 'تصميم وتنفيذ جدار حماية وتوزيع 16 كاميرا مراقبة عالية الدقة في إب.', '2026-10');
    }
    if (tech) {
      insPort.run(tech.id, 'تأسيس كهرباء وسباكة دور سكني كامل', 'تنفيذ التمديدات ولوحة التوزيع والقواطع الحديثة وفق معايير السلامة.', '2026-11');
    }
    if (sara) {
      insPort.run(sara.id, 'تطبيق متجر وتوصيل محلي بـ Flutter', 'بناء تطبيق أندرويد وآيفون متكامل مع لوحة إدارة.', '2026-09');
    }
  }

  // 6. Seed Sample Launch Coupon & Related Categories
  db.prepare(`
    INSERT OR IGNORE INTO coupons (code, discount_type, discount_value, currency, applies_to, max_uses, expires_at)
    VALUES ('DARB50', 'percent', 50, 'YER', 'all', 500, '2027-12-31')
  `).run();

  const existingRelations = db.prepare('SELECT COUNT(*) AS c FROM category_relations').get().c;
  if (existingRelations === 0) {
    const cats = db.prepare('SELECT id, name_ar FROM categories').all();
    const findCat = (part) => cats.find((c) => c.name_ar.includes(part))?.id;
    const maint = findCat('صيانة المنازل');
    const hvac = findCat('التبريد');
    const solar = findCat('الطاقة الشمسية');
    const dev = findCat('البرمجة');
    const sec = findCat('الأمن السيبراني');
    const insRel = db.prepare('INSERT OR IGNORE INTO category_relations (category_id, related_category_id) VALUES (?, ?)');
    if (maint && hvac) {
      insRel.run(maint, hvac);
      insRel.run(hvac, maint);
    }
    if (maint && solar) {
      insRel.run(maint, solar);
      insRel.run(solar, maint);
    }
    if (dev && sec) {
      insRel.run(dev, sec);
      insRel.run(sec, dev);
    }
  }
}

module.exports = {
  hasColumn,
  ensureColumn,
  withTransaction,
  applySchemaV2,
  seedV2Data,
};

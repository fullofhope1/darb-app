const crypto = require('node:crypto');
const { getDb } = require('../../db/database');

let initialized = false;

function initEnterpriseTables() {
  if (initialized) return;
  const db = getDb();

  db.exec(`
    CREATE TABLE IF NOT EXISTS geo_branches (
      id TEXT PRIMARY KEY,
      name_ar TEXT NOT NULL,
      city_code TEXT NOT NULL,
      manager_name TEXT DEFAULT '',
      phone TEXT DEFAULT '',
      districts_json TEXT DEFAULT '[]',
      is_active INTEGER DEFAULT 1,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS subcategories (
      id TEXT PRIMARY KEY,
      category_id TEXT NOT NULL,
      name_ar TEXT NOT NULL,
      description TEXT DEFAULT '',
      is_active INTEGER DEFAULT 1,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS ip_blacklist (
      id TEXT PRIMARY KEY,
      ip_address TEXT NOT NULL UNIQUE,
      reason TEXT NOT NULL,
      blocked_by TEXT DEFAULT 'SOC_AUTO',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS coupons (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      discount_percent INTEGER NOT NULL,
      max_uses INTEGER DEFAULT 100,
      used_count INTEGER DEFAULT 0,
      expires_at TEXT DEFAULT '',
      is_active INTEGER DEFAULT 1,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS subscription_tiers (
      id TEXT PRIMARY KEY,
      name_ar TEXT NOT NULL,
      price_yer INTEGER NOT NULL,
      duration_days INTEGER DEFAULT 30,
      features_json TEXT DEFAULT '[]',
      badge_included INTEGER DEFAULT 0,
      is_active INTEGER DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS wallets (
      user_id TEXT PRIMARY KEY,
      balance_yer INTEGER DEFAULT 0,
      frozen_yer INTEGER DEFAULT 0,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS wallet_transactions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      type TEXT NOT NULL,
      amount_yer INTEGER NOT NULL,
      status TEXT DEFAULT 'pending',
      reference_note TEXT DEFAULT '',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS support_tickets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      subject TEXT NOT NULL,
      category TEXT DEFAULT 'general',
      priority TEXT DEFAULT 'medium',
      status TEXT DEFAULT 'open',
      message TEXT NOT NULL,
      admin_reply TEXT DEFAULT '',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS broadcast_announcements (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      target_role TEXT DEFAULT 'all',
      created_by TEXT DEFAULT '',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
  `);

  seedEnterpriseDefaults(db);
  initialized = true;
}

function seedEnterpriseDefaults(db) {
  // 1. Geo Branches
  const branchCount = db.prepare('SELECT COUNT(*) AS c FROM geo_branches').get().c;
  if (branchCount === 0) {
    const ins = db.prepare(
      'INSERT INTO geo_branches (id, name_ar, city_code, manager_name, phone, districts_json) VALUES (?, ?, ?, ?, ?, ?)'
    );
    const branches = [
      ['br-sanaa', 'فرع أمانة العاصمة - صنعاء', 'SAH', 'م. عبد الله الحداد', '771001001', JSON.stringify(['السبعين', 'حدة', 'التحرير', 'شعوب', 'معين'])],
      ['br-ibb', 'فرع محافظة إب (المقر الرئيسي)', 'IBB', 'أ. طارق العنسي', '772002002', JSON.stringify(['الظهار', 'المشنة', 'جبلة', 'يريم', 'القاعدة'])],
      ['br-aden', 'فرع العاصمة المؤقتة - عدن', 'ADE', 'م. سامي اليافعي', '773003003', JSON.stringify(['كريتر', 'المنصورة', 'خور مكسر', 'المعلا', 'الشيخ عثمان'])],
      ['br-taiz', 'فرع محافظة تعز', 'TAI', 'أ. وائل الشرعبي', '774004004', JSON.stringify(['القاهرة', 'المظفر', 'صالة', 'الحوبان'])],
      ['br-mukalla', 'فرع حضرموت - المكلا', 'MKX', 'م. خالد باوزير', '775005005', JSON.stringify(['فوة', 'الديس', 'الشرج', 'المكلا القديمة'])],
      ['br-hodeidah', 'فرع محافظة الحديدة', 'HOD', 'أ. نبيل الأهدل', '776006006', JSON.stringify(['الحالي', 'الحوك', 'الميناء'])],
    ];
    for (const b of branches) ins.run(...b);
  }

  // 2. Subcategories
  const subCount = db.prepare('SELECT COUNT(*) AS c FROM subcategories').get().c;
  if (subCount === 0) {
    const cats = db.prepare('SELECT id, name_ar FROM categories LIMIT 6').all();
    const ins = db.prepare('INSERT INTO subcategories (id, category_id, name_ar, description) VALUES (?, ?, ?, ?)');
    const map = [
      ['تطوير تطبيقات الجوال (Flutter / Android)', 'بناء تطبيقات آمنة متصلة بالسحابة'],
      ['الأمن السيبراني واختبار الاختراق', 'تقييم الثغرات وتأمين الخوادم والتطبيقات'],
      ['تصميم الهويات البصرية وواجهات UI/UX', 'تصميم شعارات وتجربة مستخدم احترافية'],
      ['صيانة التكييف والتبريد المركزي', 'تركيب وصيانة المكيفات بجميع أنواعها'],
      ['تمديدات الطاقة الشمسية والكهرباء', 'تصميم وتركيب منظومات الطاقة الشمسية'],
      ['السباكة والتمديدات الصحية الحديثة', 'كشف التسربات وتأسيس شبكات المياه'],
    ];
    cats.forEach((cat, idx) => {
      const pair = map[idx % map.length];
      ins.run(`sub-${idx + 1}-a`, cat.id, pair[0], pair[1]);
      ins.run(`sub-${idx + 1}-b`, cat.id, `استشارات وتدريب في ${cat.name_ar}`, `جلسات استشارية متخصصة في مجال ${cat.name_ar}`);
    });
  }

  // 3. Subscription Tiers
  const tierCount = db.prepare('SELECT COUNT(*) AS c FROM subscription_tiers').get().c;
  if (tierCount === 0) {
    const ins = db.prepare(
      'INSERT INTO subscription_tiers (id, name_ar, price_yer, duration_days, features_json, badge_included) VALUES (?, ?, ?, ?, ?, ?)'
    );
    ins.run('tier-basic', 'الباقة الأساسية (للمزودين الجدد)', 5000, 30, JSON.stringify(['تقديم حتى 15 عرضاً شهرياً', 'ظهور قياسي في دليل المزودين', 'دعم فني عبر التذاكر']), 0);
    ins.run('tier-pro', 'الباقة الاحترافية (الأكثر طلباً)', 12000, 30, JSON.stringify(['عروض غير محدودة', 'أولوية الظهور في نتائج البحث', 'تقارير أداء وأرباح شهرية', 'دعم فني أولوية عالية']), 0);
    ins.run('tier-gold', 'الباقة الذهبية + الشارة الزرقاء', 20000, 30, JSON.stringify(['عروض غير محدودة', 'شارة التوثيق الزرقاء مشمولة', 'ظهور مميز في الصفحة الرئيسية', 'حماية وأولوية قصوى في النزاعات']), 1);
  }

  // 4. Coupons
  const couponCount = db.prepare('SELECT COUNT(*) AS c FROM coupons').get().c;
  if (couponCount === 0) {
    const ins = db.prepare('INSERT INTO coupons (id, code, discount_percent, max_uses, used_count, expires_at) VALUES (?, ?, ?, ?, ?, ?)');
    ins.run('cpn-1', 'DARB2026', 25, 200, 14, '2026-12-31');
    ins.run('cpn-2', 'WELCOME15', 15, 500, 42, '2026-12-31');
    ins.run('cpn-3', 'VIP50', 50, 20, 3, '2026-09-30');
  }

  // 5. SOC IP Blacklist sample
  const ipCount = db.prepare('SELECT COUNT(*) AS c FROM ip_blacklist').get().c;
  if (ipCount === 0) {
    const ins = db.prepare('INSERT INTO ip_blacklist (id, ip_address, reason, blocked_by) VALUES (?, ?, ?, ?)');
    ins.run('blk-1', '185.220.101.45', 'محاولات حقن SQLi متكررة على /api/v1/auth/login', 'SOC_AUTO_WAF');
    ins.run('blk-2', '45.155.205.92', 'هجوم Brute Force مكثف (تجاوز حد الطلبات)', 'SOC_ADMIN');
  }

  // 6. Sample Wallets & Support Tickets for existing demo users
  const users = db.prepare('SELECT id, role FROM users LIMIT 5').all();
  const wCount = db.prepare('SELECT COUNT(*) AS c FROM wallets').get().c;
  if (wCount === 0 && users.length > 0) {
    const insW = db.prepare('INSERT OR IGNORE INTO wallets (user_id, balance_yer, frozen_yer) VALUES (?, ?, ?)');
    const insTx = db.prepare('INSERT INTO wallet_transactions (id, user_id, type, amount_yer, status, reference_note) VALUES (?, ?, ?, ?, ?, ?)');
    for (const u of users) {
      const bal = u.role === 'provider' ? 85000 : 25000;
      insW.run(u.id, bal, u.role === 'provider' ? 10000 : 0);
      insTx.run(crypto.randomUUID(), u.id, u.role === 'provider' ? 'earning' : 'deposit', bal, 'completed', 'رصيد افتتاحي موثّق عبر التحويل البنكي');
    }
    if (users[0]) {
      insTx.run(crypto.randomUUID(), users[0].id, 'withdrawal', 15000, 'pending', 'طلب سحب أرباح إلى محفظة جوالي #JW-9921');
    }
  }

  const tCount = db.prepare('SELECT COUNT(*) AS c FROM support_tickets').get().c;
  if (tCount === 0 && users.length > 0) {
    const insT = db.prepare(
      'INSERT INTO support_tickets (id, user_id, subject, category, priority, status, message, admin_reply) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    );
    insT.run('tkt-101', users[0].id, 'استفسار حول تفعيل الشارة الزرقاء للمزودين', 'verification', 'high', 'open', 'السلام عليكم، قمت برفع إيصال التوثيق وأرجو مراجعته في أقرب وقت.', '');
    insT.run('tkt-102', users[Math.min(1, users.length - 1)].id, 'طلب إضافة منطقة جديدة ضمن فرع إب', 'branches', 'medium', 'resolved', 'نرجو إضافة منطقة العدين ضمن خيارات فرع إب.', 'تم اعتماد المنطقة وإضافتها بنجاح ضمن نطاق فرع إب.');
  }
}

module.exports = { initEnterpriseTables };

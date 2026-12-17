const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const env = require('../config/env');
const { encryptAtRest } = require('../security/crypto');
const bcrypt = require('bcryptjs');

let dbInstance = null;

function createSchema(db) {
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone_encrypted TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user', 'admin')),
      is_provider INTEGER NOT NULL DEFAULT 0,
      kyc_status TEXT NOT NULL DEFAULT 'none' CHECK(kyc_status IN ('none', 'pending', 'approved', 'rejected')),
      kyc_doc_type TEXT DEFAULT '',
      kyc_doc_encrypted TEXT,
      kyc_notes TEXT DEFAULT '',
      kyc_rejection_reason TEXT DEFAULT '',
      is_verified INTEGER NOT NULL DEFAULT 0,
      email_verified INTEGER NOT NULL DEFAULT 0,
      phone_verified INTEGER NOT NULL DEFAULT 0,
      bio TEXT DEFAULT '',
      specialty TEXT DEFAULT '',
      country TEXT NOT NULL DEFAULT 'اليمن',
      governorate TEXT NOT NULL DEFAULT 'صنعاء',
      district TEXT NOT NULL DEFAULT 'السبعين',
      city TEXT NOT NULL DEFAULT 'صنعاء',
      latitude REAL,
      longitude REAL,
      service_radius_km INTEGER NOT NULL DEFAULT 25,
      preferred_lang TEXT NOT NULL DEFAULT 'ar' CHECK(preferred_lang IN ('ar', 'en')),
      is_active INTEGER NOT NULL DEFAULT 1,
      mfa_enabled INTEGER NOT NULL DEFAULT 0,
      mfa_secret_encrypted TEXT,
      failed_login_attempts INTEGER NOT NULL DEFAULT 0,
      locked_until TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS otp_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      channel TEXT NOT NULL CHECK(channel IN ('email', 'sms', 'whatsapp')),
      target TEXT NOT NULL,
      purpose TEXT NOT NULL CHECK(purpose IN ('verify_account', 'password_reset')),
      code_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS refresh_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      jti TEXT NOT NULL UNIQUE,
      token_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      revoked_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS revoked_access_tokens (
      jti TEXT PRIMARY KEY,
      expires_at TEXT NOT NULL,
      revoked_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name_ar TEXT NOT NULL UNIQUE,
      name_en TEXT NOT NULL,
      description_ar TEXT NOT NULL DEFAULT '',
      description_en TEXT NOT NULL DEFAULT '',
      icon_name TEXT NOT NULL DEFAULT 'category',
      is_sensitive INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS provider_categories (
      user_id INTEGER NOT NULL,
      category_id INTEGER NOT NULL,
      PRIMARY KEY (user_id, category_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS services (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      provider_id INTEGER NOT NULL,
      category_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      pricing_type TEXT NOT NULL DEFAULT 'fixed' CHECK(pricing_type IN ('fixed', 'negotiable', 'inspection', 'scheduled')),
      price REAL NOT NULL DEFAULT 0 CHECK(price >= 0),
      duration_label TEXT NOT NULL DEFAULT 'حسب الاتفاق',
      country TEXT NOT NULL DEFAULT 'اليمن',
      governorate TEXT NOT NULL DEFAULT 'صنعاء',
      district TEXT NOT NULL DEFAULT 'السبعين',
      city TEXT NOT NULL DEFAULT 'صنعاء',
      latitude REAL,
      longitude REAL,
      is_featured INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (provider_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS service_requests (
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
      budget REAL DEFAULT 0,
      agreed_price REAL DEFAULT 0,
      agreed_duration TEXT DEFAULT '',
      delivery_note TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open'
        CHECK(status IN ('open', 'in_progress', 'submitted', 'completed', 'cancelled')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (requester_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT,
      FOREIGN KEY (service_id) REFERENCES services(id) ON DELETE SET NULL,
      FOREIGN KEY (assigned_provider_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS request_offers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_id INTEGER NOT NULL,
      provider_id INTEGER NOT NULL,
      price REAL NOT NULL DEFAULT 0 CHECK(price >= 0),
      duration_label TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'accepted', 'rejected')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(request_id, provider_id),
      FOREIGN KEY (request_id) REFERENCES service_requests(id) ON DELETE CASCADE,
      FOREIGN KEY (provider_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_id INTEGER NOT NULL,
      sender_id INTEGER NOT NULL,
      msg_type TEXT NOT NULL DEFAULT 'text' CHECK(msg_type IN ('text', 'location')),
      content_encrypted TEXT NOT NULL,
      latitude REAL,
      longitude REAL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (request_id) REFERENCES service_requests(id) ON DELETE CASCADE,
      FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_id INTEGER NOT NULL UNIQUE,
      reviewer_id INTEGER NOT NULL,
      provider_id INTEGER NOT NULL,
      rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
      comment TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (request_id) REFERENCES service_requests(id) ON DELETE CASCADE,
      FOREIGN KEY (reviewer_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (provider_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS disputes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_id INTEGER NOT NULL,
      raised_by_id INTEGER NOT NULL,
      reason TEXT NOT NULL,
      description TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'resolved', 'closed')),
      resolution_note TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (request_id) REFERENCES service_requests(id) ON DELETE CASCADE,
      FOREIGN KEY (raised_by_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS subscription_plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name_ar TEXT NOT NULL,
      name_en TEXT NOT NULL,
      price_monthly REAL NOT NULL DEFAULT 0,
      max_offers_per_month INTEGER NOT NULL DEFAULT 5,
      max_services INTEGER NOT NULL DEFAULT 3,
      featured_priority INTEGER NOT NULL DEFAULT 0,
      description_ar TEXT NOT NULL DEFAULT '',
      description_en TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS provider_subscriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      plan_id INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'active', 'expired', 'cancelled')),
      payment_ref TEXT DEFAULT '',
      starts_at TEXT,
      expires_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (plan_id) REFERENCES subscription_plans(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS ads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      provider_id INTEGER,
      title_ar TEXT NOT NULL,
      title_en TEXT NOT NULL,
      subtitle_ar TEXT NOT NULL DEFAULT '',
      subtitle_en TEXT NOT NULL DEFAULT '',
      target_city TEXT NOT NULL DEFAULT 'الكل',
      badge_text TEXT NOT NULL DEFAULT 'مميّز',
      color_hex TEXT NOT NULL DEFAULT '#1B6B3E',
      link_service_id INTEGER,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'active', 'paused')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (provider_id) REFERENCES users(id) ON DELETE SET NULL,
      FOREIGN KEY (link_service_id) REFERENCES services(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'system',
      reference_id INTEGER,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reporter_id INTEGER NOT NULL,
      target_type TEXT NOT NULL CHECK(target_type IN ('service', 'request', 'user')),
      target_id INTEGER NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'resolved', 'dismissed')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (reporter_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS security_audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      event_type TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'INFO' CHECK(severity IN ('INFO', 'WARN', 'HIGH', 'CRITICAL')),
      ip_address TEXT,
      endpoint TEXT,
      details TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    );
  `);
}

function seedInitialData(db) {
  const userCount = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
  if (userCount > 0) return;

  const insertUser = db.prepare(`
    INSERT INTO users (
      full_name, email, phone_encrypted, password_hash, role, is_provider, kyc_status,
      is_verified, email_verified, phone_verified, bio, specialty, country, governorate, district, city, latitude, longitude
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const adminHash = bcrypt.hashSync('Admin@12345', 10);
  const userHash = bcrypt.hashSync('User@12345', 10);

  const adminId = insertUser.run(
    'إدارة منصة درب',
    'admin@darb.local',
    encryptAtRest('770000001'),
    adminHash,
    'admin', 0, 'approved', 1, 1, 1,
    'الإدارة المركزية لمنصة درب.',
    'إدارة المنصة',
    'اليمن', 'صنعاء', 'السبعين', 'صنعاء', 15.3694, 44.1910
  ).lastInsertRowid;

  const provider1Id = insertUser.run(
    'مزود تجريبي - تقنية وأمن',
    'khaled@darb.local',
    encryptAtRest('771111111'),
    userHash,
    'user', 1, 'approved', 1, 1, 1,
    'بيانات تجريبية لمقدم خدمات الأمن السيبراني والبرمجة والشبكات.',
    'الأمن السيبراني والبرمجة',
    'اليمن', 'إب', 'الظهار', 'إب', 13.9667, 44.1833
  ).lastInsertRowid;

  const provider2Id = insertUser.run(
    'مزود تجريبي - برمجة وتصميم',
    'sara@darb.local',
    encryptAtRest('772222222'),
    userHash,
    'user', 1, 'approved', 1, 1, 1,
    'بيانات تجريبية لمطورة تطبيقات ومصممة واجهات.',
    'تطوير التطبيقات والتصميم',
    'اليمن', 'صنعاء', 'الوحدة', 'صنعاء', 15.3694, 44.1910
  ).lastInsertRowid;

  const provider3Id = insertUser.run(
    'مزود تجريبي - صيانة ميدانية',
    'tech@darb.local',
    encryptAtRest('773333333'),
    userHash,
    'user', 1, 'approved', 1, 1, 1,
    'بيانات تجريبية لفني صيانة كهرباء وسباكة وتمديدات.',
    'كهرباء وسباكة وصيانة منازل',
    'اليمن', 'إب', 'المشنة', 'إب', 13.9720, 44.1790
  ).lastInsertRowid;

  const requesterId = insertUser.run(
    'مستخدم تجريبي - طالب خدمة',
    'user@darb.local',
    encryptAtRest('774444444'),
    userHash,
    'user', 0, 'none', 0, 1, 0,
    'حساب تجريبي لطلب الخدمات ومقارنة العروض.',
    '',
    'اليمن', 'إب', 'الظهار', 'إب', 13.9650, 44.1800
  ).lastInsertRowid;

  // All 24 Categories (matching SCREENS.md #11 & #107, with sensitive KYC flags for medical/legal/engineering)
  const insertCat = db.prepare(`
    INSERT INTO categories (name_ar, name_en, description_ar, description_en, icon_name, is_sensitive)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const cats = [
    ['صيانة المنازل والسباكة والكهرباء', 'Home Maintenance, Plumbing & Electricity', 'كهرباء، سباكة، مكيفات، وصيانة منزلية.', 'Electrical, plumbing, AC, and home repairs.', 'build', 0],
    ['البرمجة وتطوير التطبيقات', 'Programming & App Development', 'تطوير تطبيقات الموبايل والمواقع والأنظمة.', 'Mobile apps, websites, and cloud APIs.', 'code', 0],
    ['الأمن السيبراني والشبكات', 'Cybersecurity & Networks', 'تدقيق أمني، شبكات، وكاميرات مراقبة.', 'Security audits, networks, and CCTV.', 'security', 0],
    ['الخدمات الطبية والتمريض المنزلي', 'Medical & Home Nursing Services', 'رعاية تمريضية واستشارات طبية (يتطلب توثيق KYC).', 'Home nursing & medical care (KYC mandatory).', 'medical_services', 1],
    ['الاستشارات القانونية والمحاماة', 'Legal Consulting & Law', 'صياغة عقود واستشارات قانونية (يتطلب توثيق KYC).', 'Contracts & legal advice (KYC mandatory).', 'gavel', 1],
    ['الهندسة المعمارية والمدنية', 'Architecture & Civil Engineering', 'مخططات هندسية وإشراف ميداني (يتطلب توثيق KYC).', 'Engineering plans & supervision (KYC mandatory).', 'architecture', 1],
    ['النقل والتوصيل والشحن', 'Delivery, Moving & Logistics', 'نقل أثاث وتوصيل طرود وشحن بين المحافظات.', 'Moving, delivery, and logistics.', 'local_shipping', 0],
    ['البناء والمقاولات والترميم', 'Construction & Renovation', 'مقاولات بناء، دهانات، وديكور جبسي.', 'Construction, painting, and decor.', 'construction', 0],
    ['صيانة السيارات والميكانيك', 'Auto Repair & Mechanics', 'ميكانيك، كهرباء سيارات، وفحص متنقل.', 'Auto mechanics & mobile diagnostics.', 'directions_car', 0],
    ['التصميم الجرافيكي والهوية', 'Graphic Design & Branding', 'تصميم شعارات، هويات بصرية، وإعلانات.', 'Logos, branding, and marketing design.', 'palette', 0],
    ['التصوير والمونتاج والصوتيات', 'Photography, Video & Audio', 'تصوير مناسبات ومنتجات ومونتاج فيديو.', 'Event photography and video editing.', 'videocam', 0],
    ['التعليم والدروس الخصوصية', 'Tutoring & Education', 'دروس تقوية، لغات، وتحضير اختبارات.', 'Private tutoring, languages, and prep.', 'school', 0],
    ['صيانة الهواتف والحواسيب', 'Phone & Computer Repair', 'صيانة جوالات، لابتوبات، واستعادة بيانات.', 'Smartphone and laptop hardware/software repair.', 'devices', 0],
    ['الطاقة الشمسية والبطاريات', 'Solar Energy & Inverters', 'تركيب وصيانة منظومات الطاقة الشمسية.', 'Solar panels, inverters, and battery systems.', 'solar_power', 0],
    ['التنظيف ومكافحة الحشرات', 'Cleaning & Pest Control', 'تنظيف منازل، خزانات مياه، ومكافحة حشرات.', 'Home cleaning, water tanks, and pest control.', 'cleaning_services', 0],
    ['التسويق الرقمي وإدارة الحسابات', 'Digital Marketing & Social Media', 'إدارة حملات إعلانية وتحسين محركات البحث.', 'Ad campaigns, SEO, and social media.', 'campaign', 0],
    ['الترجمة وكتابة المحتوى', 'Translation & Content Writing', 'ترجمة معتمدة، كتابة مقالات، وتدقيق لغوي.', 'Translation, copywriting, and proofreading.', 'translate', 0],
    ['المحاسبة والخدمات المالية', 'Accounting & Bookkeeping', 'مسك دفاتر، تقارير مالية، وجرد مخازن.', 'Bookkeeping, financial reports, and inventory.', 'calculate', 0],
    ['المناسبات والضيافة والتجهيزات', 'Events, Catering & Hospitality', 'تنظيم حفلات، ضيافة، وتجهيز قاعات.', 'Event planning and catering services.', 'celebration', 0],
    ['الخياطة والتفصيل والأعمال اليدوية', 'Tailoring & Handcrafts', 'تفصيل ملابس، ستائر، ومشغولات يدوية.', 'Custom tailoring and handcrafts.', 'checkroom', 0],
    ['الزراعة وتنسيق الحدائق', 'Agriculture & Landscaping', 'تصميم حدائق، شبكات ري، ورعاية مزارع.', 'Garden landscaping and irrigation.', 'yard', 0],
    ['خدمات التبريد والتكييف', 'HVAC & Refrigeration', 'تركيب وتعبئة وصيانة المكيفات والثلاجات.', 'AC installation and refrigeration repair.', 'ac_unit', 0],
    ['الألمنيوم والحدادة والنجارة', 'Aluminum, Welding & Carpentry', 'تفصيل أبواب، مطابخ، وأعمال خشب وحديد.', 'Doors, kitchens, carpentry, and welding.', 'carpenter', 0],
    ['خدمات أخرى ومتنوعة', 'Other & Custom Services', 'أي مهارة أو خدمة أخرى غير مدرجة أعلاه.', 'Any other technical or physical skill.', 'apps', 0],
  ];

  const catIds = [];
  for (const c of cats) {
    catIds.push(insertCat.run(...c).lastInsertRowid);
  }

  const [cMaint, cDev, cSec, , , , , , , cDesign] = catIds;

  const linkCat = db.prepare('INSERT INTO provider_categories (user_id, category_id) VALUES (?, ?)');
  linkCat.run(provider1Id, cSec);
  linkCat.run(provider1Id, cDev);
  linkCat.run(provider2Id, cDev);
  linkCat.run(provider2Id, cDesign);
  linkCat.run(provider3Id, cMaint);

  const insertService = db.prepare(`
    INSERT INTO services (
      provider_id, category_id, title, description, pricing_type, price, duration_label,
      country, governorate, district, city, latitude, longitude, is_featured
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const s1 = insertService.run(
    provider3Id, cMaint,
    'بيانات تجريبية: صيانة كهرباء وسباكة منزلية',
    'خدمة تجريبية لفحص وإصلاح الأعطال الكهربائية وتسريبات السباكة.',
    'inspection', 15, 'نفس اليوم', 'اليمن', 'إب', 'المشنة', 'إب', 13.9720, 44.1790, 1
  ).lastInsertRowid;

  const s2 = insertService.run(
    provider1Id, cSec,
    'بيانات تجريبية: تركيب كاميرات مراقبة وتأمين شبكات',
    'خدمة تجريبية لتركيب الكاميرات وتأمين الشبكة المنزلية والمكتبية.',
    'negotiable', 60, 'يوم واحد', 'اليمن', 'إب', 'الظهار', 'إب', 13.9667, 44.1833, 1
  ).lastInsertRowid;

  insertService.run(
    provider2Id, cDev,
    'بيانات تجريبية: تطوير تطبيق موبايل وموقع سحابي',
    'خدمة تجريبية لتصميم وبرمجة تطبيقات متعددة المنصات.',
    'fixed', 150, '7 أيام', 'اليمن', 'صنعاء', 'الوحدة', 'صنعاء', 15.3694, 44.1910, 1
  );

  const insertReq = db.prepare(`
    INSERT INTO service_requests (
      requester_id, category_id, title, details_encrypted, address_encrypted,
      country, governorate, district, city, latitude, longitude, preferred_date, booking_slot, pricing_type, budget, status
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open')
  `);

  const req1 = insertReq.run(
    requesterId, cMaint,
    'طلب تجريبي: فحص وتبديل قاطع كهربائي رئيسي',
    encryptAtRest('بيانات تجريبية: طلب معاينة وتغيير قاطع كهربائي رئيسي.'),
    encryptAtRest('إب - مديرية الظهار'),
    'اليمن', 'إب', 'الظهار', 'إب', 13.9650, 44.1800, '2026-12-05', '10:00 صباحاً', 'inspection', 25
  ).lastInsertRowid;

  const req2 = insertReq.run(
    requesterId, cDev,
    'طلب تجريبي: تطوير واجهة ربط سحابية',
    encryptAtRest('بيانات تجريبية: نحتاج مبرمج لربط واجهات برمجية مع تنبيهات.'),
    encryptAtRest('صنعاء - عن بُعد'),
    'اليمن', 'صنعاء', 'السبعين', 'صنعاء', 15.3694, 44.1910, '2026-12-10', 'في أقرب وقت', 'negotiable', 80
  ).lastInsertRowid;

  const insertOffer = db.prepare(`
    INSERT INTO request_offers (request_id, provider_id, price, duration_label, message)
    VALUES (?, ?, ?, ?, ?)
  `);
  insertOffer.run(req1, provider3Id, 20, 'خلال ساعتين', 'عرض تجريبي: متاح للمعاينة والإصلاح اليوم.');
  insertOffer.run(req2, provider2Id, 75, '3 أيام', 'عرض تجريبي: تنفيذ متكامل مع اختبارات.');

  const insertPlan = db.prepare(`
    INSERT INTO subscription_plans (code, name_ar, name_en, price_monthly, max_offers_per_month, max_services, featured_priority, description_ar, description_en)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const freePlanId = insertPlan.run(
    'free', 'الباقة المجانية', 'Free Starter', 0, 5, 3, 0,
    'حتى 5 عروض شهرياً و3 خدمات.', 'Up to 5 offers/month & 3 services.'
  ).lastInsertRowid;
  insertPlan.run(
    'pro', 'الباقة الأساسية', 'Basic Pro', 15, 50, 15, 1,
    '50 عرضاً شهرياً وظهور متقدم.', '50 offers/month & priority listing.'
  );
  const goldPlanId = insertPlan.run(
    'gold', 'الباقة المميّزة', 'Featured Gold', 35, 999, 50, 2,
    'عروض وخدمات غير محدودة وشارة مميز.', 'Unlimited offers, services & featured badge.'
  ).lastInsertRowid;

  const insertSub = db.prepare(`
    INSERT INTO provider_subscriptions (user_id, plan_id, status, payment_ref, starts_at, expires_at)
    VALUES (?, ?, 'active', ?, datetime('now'), datetime('now', '+30 days'))
  `);
  insertSub.run(provider1Id, goldPlanId, 'SUB-SEED-001');
  insertSub.run(provider2Id, goldPlanId, 'SUB-SEED-002');
  insertSub.run(provider3Id, freePlanId, 'SUB-SEED-003');

  const insertAd = db.prepare(`
    INSERT INTO ads (provider_id, title_ar, title_en, subtitle_ar, subtitle_en, target_city, badge_text, color_hex, link_service_id, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')
  `);
  insertAd.run(
    provider3Id,
    'بيانات تجريبية: عروض الصيانة المنزلية في إب',
    'Demo: Home Repair Offers in Ibb',
    'خدمات كهرباء وسباكة فورية',
    'Electrical & plumbing services',
    'إب', 'مميّز', '#1B6B3E', s1
  );
  insertAd.run(
    provider1Id,
    'بيانات تجريبية: أنظمة المراقبة والأمن السيبراني',
    'Demo: CCTV & Cybersecurity',
    'متاح في المحافظات وعن بُعد',
    'Available across Yemen & remotely',
    'الكل', 'إعلان', '#C6963D', s2
  );

  db.prepare(`
    INSERT INTO security_audit_logs (user_id, event_type, severity, ip_address, endpoint, details)
    VALUES (?, 'SYSTEM_INIT', 'INFO', '127.0.0.1', 'internal', 'تم تهيئة قاعدة بيانات درب بالـ 24 فئة ونموذج الموقع الهرمي.')
  `).run(adminId);
}

const { applySchemaV2, seedV2Data, withTransaction } = require('../shared/infrastructure/schemaV2');

function getDb(customPath) {
  if (dbInstance && !customPath) return dbInstance;
  const targetPath = customPath || env.dbPath;
  if (targetPath !== ':memory:') {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  }
  const db = new DatabaseSync(targetPath);
  createSchema(db);
  applySchemaV2(db);
  seedInitialData(db);
  seedV2Data(db);
  if (!customPath) dbInstance = db;
  return db;
}

function resetDbForTests(db) {
  dbInstance = db;
}

module.exports = {
  getDb,
  resetDbForTests,
  withTransaction,
};

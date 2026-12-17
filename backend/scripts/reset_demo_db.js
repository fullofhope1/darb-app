const fs = require('node:fs');
const path = require('node:path');
const bcrypt = require('bcryptjs');

const env = require('../src/config/env');
const { encryptAtRest } = require('../src/security/crypto');

// 1. Remove existing database & WAL files cleanly
const dbFile = path.resolve(env.dbPath);
for (const suffix of ['', '-wal', '-shm']) {
  const f = `${dbFile}${suffix}`;
  if (fs.existsSync(f)) {
    fs.unlinkSync(f);
  }
}

// 2. Re-initialize schema & default clean seed
const { getDb } = require('../src/db/database');
const db = getDb();

// 3. Add a realistic Pending KYC Provider so the Admin Portal immediately shows badge (1) for live demo approval
const userHash = bcrypt.hashSync('User@12345', 10);
const pendingProviderId = db.prepare(`
  INSERT INTO users (
    full_name, email, phone_encrypted, password_hash, role, is_provider, kyc_status,
    kyc_doc_type, kyc_doc_encrypted, kyc_notes, is_verified, email_verified, phone_verified,
    bio, specialty, country, governorate, district, city, latitude, longitude, referral_code
  )
  VALUES (?, ?, ?, ?, 'user', 1, 'pending', 'national_id', ?, ?, 0, 1, 1, ?, ?, 'اليمن', 'إب', 'المشنة', 'إب', 13.975, 44.178, 'DARB-TARIQ1')
`).run(
  'طارق محمد الشرعبي',
  'tariq@darb.local',
  encryptAtRest('773334455'),
  userHash,
  encryptAtRest('040100998877'),
  'طلب انضمام مزود جديد جاهز للمراجعة والاعتماد أمام لجنة المناقشة',
  'مطور تطبيقات موبايل ومواقع ويب بخبرة 4 سنوات.',
  'تطوير التطبيقات والبرمجة'
).lastInsertRowid;

const firstCat = db.prepare('SELECT id FROM categories ORDER BY id ASC LIMIT 1').get();
if (firstCat) {
  db.prepare('INSERT OR IGNORE INTO provider_categories (user_id, category_id) VALUES (?, ?)').run(pendingProviderId, firstCat.id);
}

// 4. Add one active agreed request with an AES-256-GCM encrypted message between user@darb.local & khaled@darb.local
const client = db.prepare("SELECT id FROM users WHERE email = 'user@darb.local'").get();
const khaled = db.prepare("SELECT id FROM users WHERE email = 'khaled@darb.local'").get();
if (client && khaled && firstCat) {
  const reqId = db.prepare(`
    INSERT INTO service_requests (
      requester_id, category_id, assigned_provider_id, title, details_encrypted, address_encrypted,
      delivery_mode, country, governorate, district, city, preferred_date,
      pricing_type, currency, budget, agreed_price, status
    )
    VALUES (?, ?, ?, ?, ?, ?, 'remote', 'اليمن', 'عن بُعد', 'أونلاين', 'عن بُعد', '2026-12-25', 'fixed', 'YER', 15000, 15000, 'in_progress')
  `).run(
    client.id,
    firstCat.id,
    khaled.id,
    'فحص وتأمين شبكة مكتب هندسي (طلب عرض حي)',
    encryptAtRest('نحتاج مراجعة إعدادات الجدار الناري وتأمين الشبكة الداخلية عن بُعد.'),
    encryptAtRest('عن بُعد (أونلاين)')
  ).lastInsertRowid;

  db.prepare(`
    INSERT INTO messages (request_id, sender_id, msg_type, content_encrypted)
    VALUES (?, ?, 'text', ?)
  `).run(reqId, client.id, encryptAtRest('السلام عليكم أستاذ خالد، هذه رسالة مشفرة بـ AES-256-GCM جاهزة للعرض.'));

  db.prepare(`
    INSERT INTO messages (request_id, sender_id, msg_type, content_encrypted)
    VALUES (?, ?, 'text', ?)
  `).run(reqId, khaled.id, encryptAtRest('وعليكم السلام، تم استلام التفاصيل وسأبدأ الفحص الأمني الآن.'));
}

console.log('======================================================');
console.log('  DARB DEMO DATABASE RESET COMPLETED SUCCESSFULLY!    ');
console.log('  - Admin: admin@darb.local / Admin@12345             ');
console.log('  - Client: user@darb.local / User@12345              ');
console.log('  - Providers: khaled@darb.local, sara@darb.local     ');
console.log('  - Pending KYC (Badge=1): tariq@darb.local           ');
console.log('======================================================');

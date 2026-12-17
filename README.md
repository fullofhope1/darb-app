# تطوير تطبيق موبايل آمن متصل بالسحابة: متجر تقديم خدمات

تنفيذ برمجي متكامل لمشروع التخرج (**برنامج الأمن السيبراني والشبكات – جامعة العلوم والتكنولوجيا، إب 2026/2027**)، يجمع بين **تطبيق Flutter/Dart** بواجهة عربية كاملة (`RTL`) و**خادم سحابي (Cloud-Ready Node.js/Express REST API)** مع دمج ضوابط الأمان منذ التصميم (**Security-by-Design**) وفق معايير **OWASP MASVS / MASTG** و**OWASP API Security Top 10**.

---

## 1. هيكل المشروع

```text
├── backend/                          # الخادم السحابي وطبقة API Gateway والأمان
│   ├── src/
│   │   ├── config/env.js             # إعدادات البيئة والتشفير وTLS
│   │   ├── db/database.js            # قاعدة بيانات SQLite مهيأة بالبيانات التجريبية
│   │   ├── middleware/
│   │   │   ├── auth.js               # التحقق من JWT وإبطال الرموز (Revocation)
│   │   │   ├── rbac.js               # التحكم بالوصول RBAC ومنع IDOR/BOLA
│   │   │   ├── securityHeaders.js    # Helmet, CORS, Rate Limiting
│   │   │   └── errorHandler.js       # معالجة الأخطاء الآمنة دون تسريب Stack Traces
│   │   ├── security/
│   │   │   ├── crypto.js             # تشفير البيانات المخزنة AES-256-GCM
│   │   │   ├── password.js           # تجزئة كلمات المرور bcrypt (cost 12) + سياسة القوة
│   │   │   ├── totp.js               # المصادقة متعددة العوامل TOTP (RFC 6238)
│   │   │   ├── jwt.js                # إدارة الجلسات وتدوير Refresh Tokens
│   │   │   ├── auditLogger.js        # التسجيل والمراقبة الأمنية (Audit Logs)
│   │   │   └── validation.js         # التحقق من المدخلات Zod + صد SQLi/XSS
│   │   ├── routes/                   # نقاط النهاية (Auth, Categories, Services, Requests, Chat, Reviews, Notifications, Admin)
│   │   ├── services/notificationService.js
│   │   ├── app.js
│   │   └── server.js                 # يدعم HTTP (تطوير) وHTTPS TLS 1.3 (إنتاج)
│   └── tests/securityAndFunctional.test.js
│
└── mobile_app/                       # تطبيق Flutter/Dart للهواتف المحمولة
    └── lib/
        ├── core/
        │   ├── config/app_config.dart
        │   ├── models/models.dart
        │   ├── network/api_client.dart & http_client_io.dart (TLS + Pinning)
        │   ├── providers/auth_provider.dart & marketplace_provider.dart
        │   └── security/
        │       ├── secure_storage_service.dart  # Keystore/Keychain عبر flutter_secure_storage
        │       └── input_validator.dart         # تحقق فوري من المدخلات
        └── screens/                  # واجهات العميل، مقدم الخدمة، ومدير النظام
```

---

## 2. تغطية الضوابط الأمنية (الفصل الثالث – القسم 3.4)

| الضابط الأمني | التطبيق البرمجي |
|---|---|
| **MFA (3.4.1)** | مصادقة ثنائية عبر TOTP (6 أرقام / 30 ثانية) مع إعداد وتفعيل من داخل التطبيق |
| **RBAC & Least Privilege (3.4.2, 3.4.10)** | فصل كامل بين أدوار `customer` و`provider` و`admin` + منع التسجيل الذاتي كـ `admin` + فحص الملكية لمنع `IDOR/BOLA` |
| **Encryption in Transit (3.4.3)** | دعم `TLS 1.3` في الخادم + دعم `Certificate Pinning` في عميل Flutter |
| **Encryption at Rest (3.4.4)** | تشفير أرقام الهواتف، أسرار MFA، تفاصيل الطلبات، العناوين، ورسائل الدردشة بـ `AES-256-GCM` |
| **Secure Storage (3.4.5)** | حفظ رموز JWT في مخزن الجهاز المشفر عبر `flutter_secure_storage` وتعطيل `android:allowBackup` |
| **Secure Password Hashing (3.4.6)** | تجزئة `bcrypt` مع `salt` تلقائي وسياسة كلمات مرور قوية |
| **Input Validation (3.4.7)** | تحقق مزدوج (Flutter + Zod على الخادم) ورفض حمولات `SQLi` و`XSS` و`Command Injection` |
| **API Security & Sessions (3.4.8, 3.4.9)** | Helmet، Rate Limiting، Refresh Token Rotation، وقفل الحساب بعد 5 محاولات فاشلة، وإبطال JWT فوراً عند الخروج |
| **Security Logging (3.4.11)** | تسجيل جميع الأحداث الأمنية في جدول `security_audit_logs` وعرضها في لوحة مدير النظام |

---

## 3. طريقة التشغيل والاختبار

### أ. تشغيل الخادم الخلفي واختباراته:
```powershell
cd backend
npm.cmd install
npm.cmd test
npm.cmd start
```

### ب. تشغيل تطبيق Flutter واختباراته:
```powershell
cd mobile_app
flutter pub get
flutter analyze
flutter test
flutter run
```
> ملاحظة: عند التشغيل على محاكي Android يتصل التطبيق تلقائياً بالعنوان `http://10.0.2.2:3000/api/v1`. عند النشر السحابي مرر:
> `flutter run --dart-define=API_BASE_URL=https://your-cloud-domain.com/api/v1`

### ج. الحسابات التجريبية الجاهزة:
- **عميل (Customer):** `customer@marketplace.local` / `Customer@12345`
- **مقدم خدمة (Provider):** `provider1@marketplace.local` / `Provider@12345`
- **مدير النظام (Admin):** `admin@marketplace.local` / `Admin@12345`

# التقرير الأمني والهندسي الشامل لمناقشة مشروع التخرج — منصة درب (DARB)
**عنوان المشروع:** تطوير تطبيق موبايل آمن متصل بالسحابة: متجر تقديم خدمات  
**المراجع:** `OWASP Mobile Top 10 (2024)`، `OWASP MASVS v2 (L1/L2)`، `OWASP MASTG`، `NIST SSDF`، وجدول مقاييس النجاح `3.2`.

---

## 1. ملخص نتائج التحليل الساكن (SAST/SCA) والديناميكي (DAST)

- **فحص تبعيات المكتبات (`npm audit`):** `0` ثغرات (`info: 0, low: 0, moderate: 0, high: 0, critical: 0`).
- **التحليل الساكن لـ Flutter (`flutter analyze`):** `No issues found!`.
- **التحليل الساكن المخصص (`node backend/scripts/run_sast_dast_audit.mjs`):** فحص `46` ملف Backend و`41` ملف Flutter وإعدادات Android (`allowBackup="false"`, `usesCleartextTraffic="false"`, `network_security_config.xml`, `SecurityContext(withTrustedRoots: false)`) ← **`0` ثغرات**.
- **التحليل الديناميكي الهجومي (`DAST`):**
  - رفض المدخلات والملفات الخبيثة (`SQLi`, `XSS`, `Command Injection`, `Path Traversal`, `EXE Magic-Byte Spoof`): **`10/10` (`100%`)**.
  - منع الوصول غير المصرح (`Unauth`, `RBAC`, `IDOR Chat`, `IDOR Media`, `BOLA Service`, `WS Unauth`, `Refresh Token Reuse`, `Brute-Force Lockout 423`): **`8/8` (`100%`)**.
  - سياسة `CORS` ورؤوس `Helmet`: رفض `https://evil-attacker.test` برمز **`403`**، إخفاء `X-Powered-By`، تفعيل `CSP` و`nosniff` و`SAMEORIGIN`.
- **الاختبارات الوظيفية والأدائية:**
  - `FTSR`: **`100%`** (`10/10` اختبارات خادم + `5/5` اختبارات Flutter).
  - `RCR`: **`100%`** (`FR-01`..`FR-15`).
  - `ART` (50 عينة): **`1.05 ms`** (الأقصى `2.26 ms` — أقل بكثير من الحد `500 ms`).
  - `RSR`: **`100.0%`** (`50/50`).

---

## 2. الثغرات التي تم اكتشافها ومعالجتها وإعادة اختبارها
1. تشديد `Certificate Pinning` في [`mobile_app/lib/core/network/http_client_io.dart`](mobile_app/lib/core/network/http_client_io.dart) باستخدام `SecurityContext(withTrustedRoots: false)` ضد هجمات MitM.
2. تعطيل `usesCleartextTraffic` العام في [`AndroidManifest.xml`](mobile_app/android/app/src/main/AndroidManifest.xml) وإضافة [`network_security_config.xml`](mobile_app/android/app/src/main/res/xml/network_security_config.xml).
3. إزالة Wildcard `*` من `CORS` في [`securityHeaders.js`](backend/src/middleware/securityHeaders.js) مع تسجيل `CORS_ORIGIN_BLOCKED`.
4. توسيع أنماط الحظر في [`validation.js`](backend/src/security/validation.js) و[`input_validator.dart`](mobile_app/lib/core/security/input_validator.dart).
5. قصر `authLimiter` في [`app.js`](backend/src/app.js) على نقاط المصادقة الحساسة فقط لرفع `RSR` إلى `100.0%`.

---

## 3. كيفية إعادة تشغيل الفحص أمام لجنة المناقشة مباشرة
```powershell
cd backend
npm.cmd test
npm.cmd audit
node scripts/run_sast_dast_audit.mjs
cd ..\mobile_app
flutter analyze
flutter test
```

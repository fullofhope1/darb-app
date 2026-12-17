# الفصل الخامس
# التنفيذ العملي وتأمين الخدمات السحابية وواجهات برمجة التطبيقات (Cloud & API Security)

*(نسخة المشروع الدائمة الجاهزة للنسخ إلى ملف Word — الصور التوثيقية محفوظة في مجلد التقارير المرافق `evidence_04..06`)*

---

## 5.1 المقدمة
يتناول هذا الفصل تأمين الطبقة الخلفية السحابية (`Node.js / Express v5 / SQLite`) وواجهات برمجة التطبيقات (`REST APIs` و`WebSocket /ws`) ولوحة الإدارة المستقلة (`/admin`) ضمن نموذج سحابي أكاديمي محلي (`Local Cloud Simulation`) مطابق لقسم `1.6` مع جاهزية كاملة للنشر السحابي الإنتاجي بـ `TLS 1.3`.

## 5.2 المكونات الأمنية المنفذة في الخادم السحابي (`backend/`)
- **النقل (`3.4.3`):** [`server.js`](backend/src/server.js) (`TLSv1.3`) و[`realtimeHub.js`](backend/src/realtime/realtimeHub.js) (حماية `/ws` بـ `JWT`).
- **التشفير المخزّن (`3.4.4`):** [`crypto.js`](backend/src/security/crypto.js) (`AES-256-GCM` للهواتف ووثائق `KYC` ورسائل الدردشة).
- **تجزئة كلمات المرور (`3.4.6`):** [`password.js`](backend/src/security/password.js) (`bcryptjs`).
- **الجلسات والرموز (`3.4.9`):** [`jwt.js`](backend/src/security/jwt.js) (`Access JWT 15m` + `Refresh Token Rotation` + كشف إعادة الاستخدام + الإبطال الفوري).
- **التفويض ومنع `IDOR/BOLA` (`3.4.2`, `3.4.10`):** [`rbac.js`](backend/src/middleware/rbac.js)، [`chatRoutes.js`](backend/src/routes/chatRoutes.js)، و[`mediaRoutes.js`](backend/src/modules/media/presentation/mediaRoutes.js).
- **تنقية المدخلات وفحص الملفات (`3.4.7`):** [`validation.js`](backend/src/security/validation.js) و[`fileStorage.js`](backend/src/shared/infrastructure/fileStorage.js) (`Magic Bytes`).
- **أمن `APIs` والمراقبة والنسخ (`3.4.8`, `3.4.11`):** [`securityHeaders.js`](backend/src/middleware/securityHeaders.js)، [`app.js`](backend/src/app.js)، [`errorHandler.js`](backend/src/middleware/errorHandler.js)، [`auditLogger.js`](backend/src/security/auditLogger.js)، و[`backup.js`](backend/src/db/backup.js) (`VACUUM INTO`).

## 5.3 سجل الأخطاء المكتشفة في السحابة وإصلاحها
1. `CORS` مفتوح بـ `*` ← تقييده بالأصول المصرح بها ورفض الأجنبي بـ `403`.
2. تداخل `authLimiter` مع `GET /auth/me` (هبوط `RSR` إلى `93.3%`) ← حصره بمسارات المصادقة الحساسة ورفع `RSR` إلى `100.0%`.
3. خطأ `400` عند إنشاء خدمة عن بُعد بحقل `city` فارغ ← تعديل `serviceSchema` وتطبيعه إلى `عن بُعد`.
4. عدم تحديث لوحة الإدارة تلقائياً عند طلب `KYC` جديد ← ربطها بـ `WebSocket /ws` وشارات عدد حية.

## 5.4 النتائج النهائية (مقارنة بجدول `3.2`)
- `npm audit`: **`0` ثغرات** | `SAST` (`46` ملف Backend): **`0` ثغرات**
- `DAST` رفض المدخلات الضارة: **`10/10` (`100%`)** | منع الوصول غير المصرح: **`8/8` (`100%`)**
- `FTSR`: **`100%`** (`10/10` خادم + `5/5` Flutter) | `RCR`: **`100%`** (`15/15`)
- `ART` (50 عينة): **`1.05 ms`** (الأقصى `2.26 ms`) | `RSR`: **`100.0%`** (`50/50`)

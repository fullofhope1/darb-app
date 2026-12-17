# الدليل الشامل للمشروع: منصة درب | DARB للخدمات الشاملة

هذا الملف يوثق **البنية المعيارية الحديثة (Domain-Driven Design - Modular Clean Architecture)** والمنفذة في منصة **درب | DARB**: فصل المنصات (تطبيق Flutter للعملاء ومقدمي الخدمات فقط vs بوابة الإدارة المستقلة على الويب `/admin`)، مسارا التوظيف المزدوج (البحث بالملفات ومعارض الأعمال vs طلبات العرض والطلب)، مراجعة الانضمام الصارمة (`Onboarding KYC`) منفصلة عن **الشارة الزرقاء المدفوعة ✓**، ومحرك المراحل التسويقية الثلاث القابل للتبديل لحظياً.
*(للاطلاع على الضوابط الأمنية، راجع: [SECURITY_DOCUMENTATION.md](./SECURITY_DOCUMENTATION.md)).*

---

## 1. المبادئ المعمارية وقرارات المنتج

1. **فصل التطبيقات والمنصات (App Separation):**
   - **تطبيق الموبايل والويب (`mobile_app/`):** مخصص **للعملاء ومقدمي الخدمات فقط** (خالي من أي شاشات إدارة).
   - **بوابة الإدارة الويب المستقلة (`backend/public/admin/` على `/admin`):** مخصصة حصرياً للإدارة والموظفين وفق نظام **RBAC** ديناميكي متعدد الأدوار والصلاحيات (`super_admin`, `kyc_officer`, `content_moderator`, `finance_officer`, `dispute_judge`).
2. **الانضمام الموحد والقبول الإجباري vs الشارة الزرقاء (✓):**
   - يسجل كل مستخدم كـ **طالب خدمة (مجاني دائماً)**، وعند رغبته بالتقديم كمزود خدمة يرفع بياناته ووثائقه عبر معالج الانضمام ويبقى **`pending`** حتى تراجعها الإدارة وتعتمدها (`approved`).
   - **الشارة الزرقاء ✓ (`blue_badge_status`)** منفصلة تماماً عن القبول الأساسي وتُمنح كمستوى ثقة وأولوية مدفوع (في المرحلة 2 و3).
3. **مراحل تسعير المنصة الثلاث (Dynamic Lifecycle Policy):**
   - **`LAUNCH_FREE` (المرحلة 1):** الانضمام إجباري ومجاني، والخدمات والعروض مجانية بالكامل للمزودين المعتمدين، بدون شارة زرقاء مدفوعة.
   - **`BADGE_MONETIZATION` (المرحلة 2):** يستمر التقديم والعمل مجاناً، وتُفعّل **الشارة الزرقاء ✓ المدفوعة** (500 YER / $1 / 4 SAR).
   - **`PROVIDER_SUBSCRIPTION` (المرحلة 3):** يتحول المزود غير المشترك إلى **وضع التصفح فقط (`Browse-Only`)** مع إمكانية إكمال أعماله المقبولة مسبقاً، ويُلزَم بالاشتراك الشهري أو السنوي لإرسال عروض أو استقبال عمل جديد.
4. **مسارا العمل للعميل (Hybrid LinkedIn + Khamsat + Mostaql + Haraj):**
   - **المسار أ — التصفح المباشر للملفات (`GET /api/v1/providers` و `/providers/:id/full`):** البحث في دليل المختصين، استعراض **معرض الأعمال (`Portfolio`)** ونسبة الالتزام والشارة الزرقاء والتقييمات، وفتح **محادثة استفسار (`Inquiry Chat`)** محمية بإخفاء أرقام الهاتف والروابط قبل الاتفاق الرسمي (`PrivacyGuard`).
   - **المسار ب — بث الطلبات والمفاوضات (`POST /api/v1/requests`):** دعم وضع التنفيذ (**عن بُعد `remote`** vs **حضوري `onsite`** مع ربط الأقسام ذات الصلة `category_relations` والنطاق الجغرافي)، ودعم تعدد العملات (**`YER`, `SAR`, `USD`**)، وحماية خصوصية العنوان والإحداثيات الدقيقة حتى قبول العرض، وإمكانية **إعادة فتح الطلب (`reopen`)** مع خصم نقاط الالتزام عند تأخر المزود.

---

## 2. هيكل النطاقات والملفات الرئيسية (`DDD Modules`)

### أ. الخادم وبوابة الإدارة (`backend/src/`)
- **`shared/kernel/`:** `DomainError.js`, `Money.js`, `GeoPoint.js`, `PrivacyGuard.js`, `DomainEventBus.js`.
- **`shared/infrastructure/`:** `schemaV2.js` (جداول `roles`, `permissions`, `role_permissions`, `user_roles`, `media_files`, `provider_portfolio_items`, `favorites`, `category_relations`, `category_proposals`, `conversations`, `conversation_messages`, `user_blocks`, `platform_settings`, `coupons`, `payment_transactions`, `coupon_redemptions`, `referrals`, `blue_badge_requests`), `fileStorage.js` (فحص التوقيع السحري للملفات حتى 5MB خارج الجذر العام), `db.js`.
- **`modules/identity/` & `middleware/rbac.js`:** `UserMapper.js` + `requirePermission(code)` + فحص التعليق المؤقت (`isUserSuspended`).
- **`modules/trust_kyc/presentation/trustRoutes.js`:** دليل المزودين، الملف الشامل مع معرض الأعمال، إدارة أعمال المزود (`/providers/portfolio`)، والمفضلة (`/favorites`).
- **`modules/catalog/presentation/catalogExtensionsRoutes.js`:** اقتراح أقسام جديدة (`/categories/proposals`) ومراجعتها من الإدارة مع دمج أو إنشاء تلقائي وعلاقات الأقسام.
- **`modules/execution_chat/presentation/conversationsRoutes.js`:** محادثات الاستفسار الموحدة (`/conversations/inquiry`, `/all`, `/:id/messages`) وحظر المستخدمين (`/users/:id/block`).
- **`modules/monetization/`:** `LifecyclePolicy.js`, `PaymentGatewayPort.js` (`ManualTransferAdapter` + `DirectWalletGatewayAdapter`), `MonetizationUseCases.js` (كوبونات `DARB50`, الإحالات، الشارة الزرقاء، والاشتراكات مع `Idempotency Key`), و`monetizationRoutes.js`.
- **`modules/media/presentation/mediaRoutes.js`:** رفع وتحميل المرفقات الآمن مع فحص صلاحية المالك أو المشارك بالمحادثة أو الإدارة (`IDOR Guard`).
- **`routes/adminRoutes.js` & `public/admin/`:** بوابة الويب المستقلة (`/admin/`) وتغطي: طابور انضمام المزودين، الشارة الزرقاء، مقترحات الأقسام وربطها، مراقبة الخدمات، محرك المراحل الثلاث، طابور الإيصالات المالية، الكوبونات والإحالات، التحكيم والعقوبات المتدرجة، وأدوار الموظفين.

### ب. تطبيق Flutter (`mobile_app/lib/`)
- نظافة تامة وتفريق معماري عن بوابة الإدارة (حُذفت شاشة الإدارة الداخلية بالكامل لصالح `/admin/`).
- `core/models/models.dart` و`core/providers/marketplace_provider.dart`: دعم كامل للشارة الزرقاء، نقاط الالتزام، العملات (`YER`/`SAR`/`USD`)، عن بُعد/حضوري، دليل المزودين، معرض الأعمال، المفضلة، محادثات الاستفسار، إعادة فتح الطلبات، الكوبونات، الإحالات، وسياسة المراحل.
- الشاشات المحدثة: `SearchFilterScreen` (تبديل بين الخدمات ودليل المختصين)، `ProviderProfileScreen` (معرض أعمال + مفضلة + حظر + استفسار)، `CreateRequestSheet` و`DepartmentFeedScreen` و`RequestDetailScreen` (عملات + عن بُعد/حضوري + إعادة فتح الطلب)، `MessagesScreen` و`ChatScreen` (الاستفسارات + الطلبات مع شريط الحماية قبل الاتفاق)، و`ProviderStudioScreen` (عرض المرحلة الحالية + الشارة الزرقاء + الكوبونات + معرض أعمالي + اقتراح قسم + كود الإحالة).

---

## 3. الحسابات التجريبية والتشغيل والاختبار

- **طالب خدمة:** `user@darb.local` / `User@12345`
- **مقدم خدمة ميدانية (مجاني):** `tech@darb.local` / `User@12345`
- **مقدم خدمة تقنية (مميز):** `khaled@darb.local` / `User@12345`
- **مدير عام النظام (عبر `/admin` فقط):** `admin@darb.local` / `Admin@12345`

### أوامر التحقق:
- **الخادم (`backend/`):** `npm.cmd test` -> **9/9** مجموعات اختبارات شاملة (`securityAndFunctional.test.js`)، والتشغيل `npm.cmd start` (`http://127.0.0.1:3000` و `/admin/`).
- **تطبيق Flutter (`mobile_app/`):** `flutter analyze` -> **`No issues found!`**، `flutter test` -> **5/5** اختبارات ناجحة، والتشغيل `flutter run -d web-server --web-port 8080 --web-hostname 127.0.0.1`.

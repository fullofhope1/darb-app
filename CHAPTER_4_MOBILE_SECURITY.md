# الفصل الرابع
# التنفيذ العملي وتأمين تطبيق الهاتف المحمول (Mobile Application Security)

*(نسخة المشروع الدائمة الجاهزة للنسخ إلى ملف Word — الصور التوثيقية محفوظة في مجلد التقارير المرافق `evidence_01..03`)*

---

## 4.1 المقدمة
يتناول هذا الفصل الجانب التطبيقي لأمن تطبيق الهاتف المحمول المطوَّر باستخدام إطار العمل **Flutter** ولغة البرمجة **Dart** ضمن منصة **"درب | DARB"** لسوق الخدمات المتعددة، وفق مبدأ **الأمن منذ التصميم (Security-by-Design)** ومعيار **OWASP MASVS v2 (L1/L2)**.

## 4.2 المكونات الأمنية المنفذة في تطبيق الجوال (`mobile_app/`)
- **MASVS-STORAGE:** [`secure_storage_service.dart`](mobile_app/lib/core/security/secure_storage_service.dart) (`FlutterSecureStorage` داخل Keystore/Keychain).
- **MASVS-NETWORK:** [`http_client_io.dart`](mobile_app/lib/core/network/http_client_io.dart) (`SecurityContext(withTrustedRoots: false)` + `PINNED_CERT_SHA1`).
- **MASVS-PLATFORM:** [`AndroidManifest.xml`](mobile_app/android/app/src/main/AndroidManifest.xml) (`allowBackup="false"`, `usesCleartextTraffic="false"`) و[`network_security_config.xml`](mobile_app/android/app/src/main/res/xml/network_security_config.xml).
- **MASVS-AUTH:** [`api_client.dart`](mobile_app/lib/core/network/api_client.dart) و[`auth_provider.dart`](mobile_app/lib/core/providers/auth_provider.dart) و[`profile_security_screen.dart`](mobile_app/lib/screens/profile/profile_security_screen.dart) (`Bearer JWT`, Refresh Rotation, `MFA TOTP`, حذف الحساب بكلمة المرور).
- **MASVS-CODE:** [`input_validator.dart`](mobile_app/lib/core/security/input_validator.dart) (رفض SQLi/XSS/Path Traversal وقوة كلمة المرور).
- **MASVS-CRYPTO / PRIVACY:** [`chat_screen.dart`](mobile_app/lib/screens/requests/chat_screen.dart) و[`darb_widgets.dart`](mobile_app/lib/core/widgets/darb_widgets.dart) (`DarbProtectedImage` عبر `ApiClient.getBinary`).

## 4.3 سجل الأخطاء والعيوب المكتشفة ومعالجتها
1. تجاوز محتمل لـ `Certificate Pinning` عبر User CA ← أُصلح بـ `SecurityContext(withTrustedRoots: false)`.
2. تفعيل `usesCleartextTraffic="true"` عاماً ← أُصلح بـ `false` + `network_security_config.xml`.
3. خطأ Regex في `input_validator.dart` (2 issues في `flutter analyze`) ← أُصلح إلى `r"..."` وأصبح `No issues found!`.
4. إنذار كاذب (`False Positive`) على تعليق `SharedPreferences` في أداة SAST ← أُصلح بتجاهل التعليقات وأصبح `findingsCount: 0`.
5. تداخل زر الإضافة (`FAB`) مع زر تعديل الخدمة في `ProviderStudioScreen` ← أُصلح بزيادة الحشو السفلي إلى `88px`.

## 4.4 نتائج اختبارات تطبيق الجوال النهائية
- `flutter analyze`: **`No issues found!`**
- فحص SAST الأمني (`41` ملف Dart + `5` ضوابط Android): **`0` ثغرات**
- `flutter test` (`widget_test.dart`): **`5/5` ناجحة (`100%`)**

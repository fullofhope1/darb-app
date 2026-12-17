import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../core/config/app_config.dart';
import '../../core/l10n/app_strings.dart';
import '../../core/providers/auth_provider.dart';
import '../../core/security/input_validator.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/darb_widgets.dart';
import 'register_screen.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _formKey = GlobalKey<FormState>();
  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();
  String _mfaOtpCode = '';
  bool _obscurePassword = true;

  @override
  void dispose() {
    _emailController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  Future<void> _submitLogin(AuthProvider auth) async {
    if (!_formKey.currentState!.validate()) return;
    final ok = await auth.login(
      email: _emailController.text.trim(),
      password: _passwordController.text,
    );
    if (ok && !auth.isMfaPending && mounted) {
      Navigator.of(context).popUntil((route) => route.isFirst);
    }
  }

  Future<void> _submitMfa(AuthProvider auth, LocaleProvider l10n) async {
    final otpErr = InputValidator.validateOtp(_mfaOtpCode);
    if (otpErr != null) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(otpErr)));
      return;
    }
    final ok = await auth.verifyMfa(_mfaOtpCode.trim());
    if (ok && mounted) {
      Navigator.of(context).popUntil((route) => route.isFirst);
    }
  }

  void _showForgotPasswordDialog(LocaleProvider l10n) {
    final emailCtrl = TextEditingController(text: _emailController.text.trim());
    final newPassCtrl = TextEditingController();
    final confirmPassCtrl = TextEditingController();
    String otpCode = '';
    String channel = 'email';
    bool otpSent = false;
    String lockedEmail = '';
    bool obscurePass = true;
    String? deliveryNote;
    bool sending = false;

    showDialog(
      context: context,
      barrierDismissible: false,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlgState) => AlertDialog(
          title: Text(l10n.tr('استعادة كلمة المرور (OTP)', 'Reset Password (OTP)')),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (!otpSent) ...[
                  TextField(
                    controller: emailCtrl,
                    keyboardType: TextInputType.emailAddress,
                    decoration: InputDecoration(
                      labelText: l10n.tr('البريد الإلكتروني المسجل', 'Registered Email'),
                      prefixIcon: const Icon(Icons.email_outlined),
                    ),
                  ),
                  const SizedBox(height: 10),
                  DropdownButtonFormField<String>(
                    initialValue: channel,
                    decoration: InputDecoration(labelText: l10n.tr('قناة إرسال الرمز', 'OTP Channel')),
                    items: [
                      DropdownMenuItem(value: 'email', child: Text(l10n.tr('البريد الإلكتروني (Email)', 'Email'))),
                      DropdownMenuItem(value: 'whatsapp', child: Text(l10n.tr('واتساب (WhatsApp)', 'WhatsApp'))),
                      DropdownMenuItem(value: 'sms', child: Text(l10n.tr('رسالة نصية (SMS)', 'SMS'))),
                    ],
                    onChanged: (v) {
                      if (v != null) setDlgState(() => channel = v);
                    },
                  ),
                  if (deliveryNote != null) ...[
                    const SizedBox(height: 10),
                    Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: AppTheme.errorColor.withValues(alpha: 0.1),
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: Text(
                        deliveryNote!,
                        style: const TextStyle(fontSize: 12, color: AppTheme.errorColor),
                      ),
                    ),
                  ],
                ] else ...[
                  Container(
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: AppTheme.yemeniGreen.withValues(alpha: 0.08),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            const Icon(Icons.lock_outline, size: 16, color: AppTheme.yemeniGreen),
                            const SizedBox(width: 6),
                            Expanded(
                              child: Text(
                                '${l10n.tr('الحساب:', 'Account:')} $lockedEmail',
                                style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700),
                              ),
                            ),
                          ],
                        ),
                        if (deliveryNote != null) ...[
                          const SizedBox(height: 4),
                          Text(
                            deliveryNote!,
                            style: const TextStyle(fontSize: 12, color: AppTheme.yemeniGreen),
                          ),
                        ],
                        Align(
                          alignment: AlignmentDirectional.centerEnd,
                          child: TextButton(
                            style: TextButton.styleFrom(
                              visualDensity: VisualDensity.compact,
                              padding: EdgeInsets.zero,
                            ),
                            onPressed: () {
                              setDlgState(() {
                                otpSent = false;
                                lockedEmail = '';
                                otpCode = '';
                                deliveryNote = null;
                                newPassCtrl.clear();
                                confirmPassCtrl.clear();
                              });
                            },
                            child: Text(
                              l10n.tr('تغيير البريد والبدء من جديد', 'Change email & restart'),
                              style: const TextStyle(fontSize: 12),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 12),
                  Text(
                    l10n.tr('أدخل رمز التحقق المكون من 6 أرقام:', 'Enter 6-digit OTP:'),
                    style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
                  ),
                  const SizedBox(height: 6),
                  DarbOtpInput(autofocus: true, onChanged: (v) => otpCode = v),
                  const SizedBox(height: 10),
                  TextField(
                    controller: newPassCtrl,
                    obscureText: obscurePass,
                    decoration: InputDecoration(
                      labelText: l10n.tr('كلمة المرور الجديدة', 'New Strong Password'),
                      helperText: l10n.tr('8+ أحرف، كبير وصغير، رقم ورمز', '8+ chars, upper/lower, digit & symbol'),
                      suffixIcon: IconButton(
                        icon: Icon(obscurePass ? Icons.visibility : Icons.visibility_off),
                        onPressed: () => setDlgState(() => obscurePass = !obscurePass),
                      ),
                    ),
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: confirmPassCtrl,
                    obscureText: obscurePass,
                    decoration: InputDecoration(
                      labelText: l10n.tr('تأكيد كلمة المرور الجديدة', 'Confirm New Password'),
                    ),
                  ),
                ],
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: Text(l10n.tr('إغلاق', 'Close'))),
            if (!otpSent)
              FilledButton(
                onPressed: sending
                    ? null
                    : () async {
                        final targetEmail = emailCtrl.text.trim();
                        final emailErr = InputValidator.validateEmail(targetEmail);
                        if (emailErr != null) {
                          ScaffoldMessenger.of(ctx).showSnackBar(SnackBar(content: Text(emailErr)));
                          return;
                        }
                        setDlgState(() => sending = true);
                        final auth = context.read<AuthProvider>();
                        final data = await auth.requestPasswordResetOtp(targetEmail, channel: channel);
                        if (!ctx.mounted) return;
                        final via = data?['deliveredVia']?.toString() ?? 'not_configured';
                        final errText = data?['error']?.toString();
                        final failed = via == 'not_configured' || via == 'failed';
                        setDlgState(() {
                          sending = false;
                          if (failed) {
                            otpSent = false;
                            deliveryNote = errText ??
                                l10n.tr(
                                  'قناة الإرسال المختارة غير مهيأة حالياً.',
                                  'Selected delivery channel is not configured.',
                                );
                          } else {
                            otpSent = true;
                            lockedEmail = targetEmail;
                            otpCode = '';
                            deliveryNote = l10n.tr(
                              'تم إرسال رمز الاستعادة. تفقد صندوق الوارد أو الرسائل.',
                              'Reset OTP sent. Check your inbox/messages.',
                            );
                          }
                        });
                      },
                child: sending
                    ? const SizedBox(height: 18, width: 18, child: CircularProgressIndicator(strokeWidth: 2))
                    : Text(l10n.tr('إرسال الرمز', 'Send OTP')),
              )
            else
              FilledButton(
                onPressed: () async {
                  final otpErr = InputValidator.validateOtp(otpCode);
                  final passErr = InputValidator.validatePassword(newPassCtrl.text, enforceStrength: true);
                  if (otpErr != null || passErr != null) {
                    ScaffoldMessenger.of(ctx).showSnackBar(
                      SnackBar(content: Text(otpErr ?? passErr ?? 'Invalid input')),
                    );
                    return;
                  }
                  if (newPassCtrl.text != confirmPassCtrl.text) {
                    ScaffoldMessenger.of(ctx).showSnackBar(
                      SnackBar(content: Text(l10n.tr('كلمتا المرور غير متطابقتين.', 'Passwords do not match.'))),
                    );
                    return;
                  }
                  final messenger = ScaffoldMessenger.of(context);
                  final auth = context.read<AuthProvider>();
                  final ok = await auth.resetPasswordWithOtp(
                    email: lockedEmail,
                    code: otpCode.trim(),
                    newPassword: newPassCtrl.text,
                  );
                  if (!ctx.mounted) return;
                  if (ok) {
                    Navigator.pop(ctx);
                    messenger.showSnackBar(
                      SnackBar(content: Text(l10n.tr('تم تغيير كلمة المرور بنجاح.', 'Password reset successfully.'))),
                    );
                  } else {
                    ScaffoldMessenger.of(ctx).showSnackBar(
                      SnackBar(content: Text(auth.errorMessage ?? 'Reset failed')),
                    );
                  }
                },
                child: Text(l10n.tr('تأكيد التغيير', 'Confirm')),
              ),
          ],
        ),
      ),
    );
  }

  void _fillDemo(String email, String password) {
    _emailController.text = email;
    _passwordController.text = password;
  }

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();
    final l10n = context.watch<LocaleProvider>();
    final theme = Theme.of(context);

    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 440),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Align(
                    alignment: AlignmentDirectional.centerEnd,
                    child: ActionChip(
                      avatar: const Icon(Icons.language, size: 16),
                      label: Text(l10n.isArabic ? 'English' : 'العربية'),
                      onPressed: l10n.toggleLocale,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Center(
                    child: Container(
                      width: 72,
                      height: 72,
                      decoration: BoxDecoration(
                        color: AppTheme.yemeniGreen,
                        borderRadius: BorderRadius.circular(20),
                        border: Border.all(color: AppTheme.darbGold, width: 2.5),
                      ),
                      child: const Icon(Icons.route_rounded, size: 40, color: Colors.white),
                    ),
                  ),
                  const SizedBox(height: 14),
                  Text(
                    l10n.tr('درب | DARB', 'DARB | درب'),
                    textAlign: TextAlign.center,
                    style: theme.textTheme.headlineMedium?.copyWith(
                      fontWeight: FontWeight.bold,
                      color: AppTheme.yemeniGreen,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    l10n.tr(
                      'منصة الخدمات الشاملة في اليمن — اطلب أي خدمة أو قدّم مهارتك',
                      'Yemen’s All-in-One Services Platform — Request or Offer Any Skill',
                    ),
                    textAlign: TextAlign.center,
                    style: theme.textTheme.bodyMedium?.copyWith(color: Colors.grey[700]),
                  ),
                  const SizedBox(height: 26),
                  if (auth.errorMessage != null) ...[
                    Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: theme.colorScheme.errorContainer,
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Text(auth.errorMessage!, style: TextStyle(color: theme.colorScheme.onErrorContainer)),
                    ),
                    const SizedBox(height: 16),
                  ],
                  if (auth.isMfaPending) ...[
                    DarbCard(
                      padding: const EdgeInsets.all(20),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Text(l10n.tr('التحقق الثنائي (MFA)', 'Two-Factor Verification'),
                              style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
                          const SizedBox(height: 8),
                          Text(l10n.tr('أدخل الرمز المكون من 6 أرقام.', 'Enter your 6-digit authenticator code.')),
                          const SizedBox(height: 16),
                          DarbOtpInput(onChanged: (v) => _mfaOtpCode = v),
                          const SizedBox(height: 16),
                          FilledButton(
                            onPressed: auth.isLoading ? null : () => _submitMfa(auth, l10n),
                            child: Text(l10n.tr('تأكيد الدخول', 'Verify & Sign In')),
                          ),
                          TextButton(
                            onPressed: auth.cancelMfaChallenge,
                            child: Text(l10n.tr('العودة', 'Back')),
                          ),
                        ],
                      ),
                    ),
                  ] else ...[
                    Form(
                      key: _formKey,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          TextFormField(
                            controller: _emailController,
                            keyboardType: TextInputType.emailAddress,
                            validator: InputValidator.validateEmail,
                            decoration: InputDecoration(
                              labelText: l10n.tr('البريد الإلكتروني', 'Email Address'),
                              prefixIcon: const Icon(Icons.email_outlined),
                            ),
                          ),
                          const SizedBox(height: 14),
                          TextFormField(
                            controller: _passwordController,
                            obscureText: _obscurePassword,
                            validator: (v) => InputValidator.validatePassword(v, enforceStrength: false),
                            decoration: InputDecoration(
                              labelText: l10n.tr('كلمة المرور', 'Password'),
                              prefixIcon: const Icon(Icons.lock_outline),
                              suffixIcon: IconButton(
                                icon: Icon(_obscurePassword ? Icons.visibility : Icons.visibility_off),
                                onPressed: () => setState(() => _obscurePassword = !_obscurePassword),
                              ),
                            ),
                          ),
                          Align(
                            alignment: AlignmentDirectional.centerEnd,
                            child: TextButton(
                              onPressed: () => _showForgotPasswordDialog(l10n),
                              child: Text(l10n.tr('نسيت كلمة المرور؟', 'Forgot Password?')),
                            ),
                          ),
                          const SizedBox(height: 6),
                          FilledButton.icon(
                            style: FilledButton.styleFrom(padding: const EdgeInsets.symmetric(vertical: 14)),
                            onPressed: auth.isLoading ? null : () => _submitLogin(auth),
                            icon: const Icon(Icons.login),
                            label: auth.isLoading
                                ? const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2))
                                : Text(l10n.tr('تسجيل الدخول', 'Sign In')),
                          ),
                          const SizedBox(height: 10),
                          OutlinedButton(
                            style: OutlinedButton.styleFrom(padding: const EdgeInsets.symmetric(vertical: 14)),
                            onPressed: () {
                              auth.clearError();
                              Navigator.of(context).push(
                                MaterialPageRoute(builder: (_) => const RegisterScreen()),
                              );
                            },
                            child: Text(l10n.tr('إنشاء حساب جديد', 'Create New Account')),
                          ),
                          const SizedBox(height: 18),
                          ExpansionTile(
                            title: Text(l10n.tr('حسابات تجريبية سريعة', 'Quick Demo Accounts')),
                            children: [
                              ListTile(
                                title: Text(l10n.tr('حساب طالب خدمة تجريبي', 'Demo Client Account')),
                                subtitle: const Text('user@darb.local'),
                                trailing: const Icon(Icons.touch_app),
                                onTap: () => _fillDemo('user@darb.local', 'User@12345'),
                              ),
                              ListTile(
                                title: Text(l10n.tr('مزود تجريبي - صيانة ميدانية', 'Demo Field Provider')),
                                subtitle: const Text('tech@darb.local'),
                                trailing: const Icon(Icons.touch_app),
                                onTap: () => _fillDemo('tech@darb.local', 'User@12345'),
                              ),
                              ListTile(
                                title: Text(l10n.tr('مزود تجريبي - تقنية وأمن', 'Demo Tech Provider')),
                                subtitle: const Text('khaled@darb.local'),
                                trailing: const Icon(Icons.touch_app),
                                onTap: () => _fillDemo('khaled@darb.local', 'User@12345'),
                              ),
                            ],
                          ),
                          const SizedBox(height: 8),
                          TextButton.icon(
                            onPressed: () {
                              final uri = Uri.parse(AppConfig.baseUrl);
                              final adminUrl = Uri.parse('${uri.scheme}://${uri.host}:${uri.port}/admin');
                              launchUrl(adminUrl, mode: LaunchMode.externalApplication);
                            },
                            icon: const Icon(Icons.admin_panel_settings_outlined, size: 18),
                            label: Text(l10n.tr('بوابة الإدارة والموظفين المستقلة (/admin)', 'Staff Web Admin Portal (/admin)')),
                          ),
                          TextButton.icon(
                            onPressed: () {
                              final ctrl = TextEditingController(text: AppConfig.baseUrl);
                              showDialog(
                                context: context,
                                builder: (ctx) => AlertDialog(
                                  title: Text(l10n.tr('إعداد عنوان الخادم (IP)', 'Server API URL')),
                                  content: Column(
                                    mainAxisSize: MainAxisSize.min,
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      TextField(
                                        controller: ctrl,
                                        decoration: InputDecoration(
                                          labelText: l10n.tr('رابط الخادم', 'API Base URL'),
                                          hintText: 'http://192.168.1.10:3000/api/v1',
                                        ),
                                      ),
                                      const SizedBox(height: 8),
                                      Wrap(
                                        spacing: 6,
                                        children: [
                                          ActionChip(
                                            label: const Text('127.0.0.1'),
                                            onPressed: () => ctrl.text = 'http://127.0.0.1:3000/api/v1',
                                          ),
                                          ActionChip(
                                            label: const Text('Emulator 10.0.2.2'),
                                            onPressed: () => ctrl.text = 'http://10.0.2.2:3000/api/v1',
                                          ),
                                        ],
                                      ),
                                    ],
                                  ),
                                  actions: [
                                    TextButton(onPressed: () => Navigator.pop(ctx), child: Text(l10n.tr('إلغاء', 'Cancel'))),
                                    FilledButton(
                                      onPressed: () {
                                        AppConfig.setRuntimeBaseUrl(ctrl.text);
                                        Navigator.pop(ctx);
                                        ScaffoldMessenger.of(context).showSnackBar(
                                          SnackBar(content: Text('${l10n.tr('تم تحديث الخادم إلى:', 'Server set to:')} ${AppConfig.baseUrl}')),
                                        );
                                      },
                                      child: Text(l10n.tr('حفظ', 'Save')),
                                    ),
                                  ],
                                ),
                              );
                            },
                            icon: const Icon(Icons.dns_outlined, size: 17),
                            label: Text(l10n.tr('إعداد عنوان الخادم (IP الشبكة)', 'Configure Server IP')),
                          ),
                        ],
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

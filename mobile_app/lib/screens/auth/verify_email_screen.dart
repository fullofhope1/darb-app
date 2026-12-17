import 'dart:async';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../core/l10n/app_strings.dart';
import '../../core/providers/auth_provider.dart';
import '../../core/security/input_validator.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/darb_widgets.dart';

class VerifyEmailScreen extends StatefulWidget {
  const VerifyEmailScreen({super.key});

  @override
  State<VerifyEmailScreen> createState() => _VerifyEmailScreenState();
}

class _VerifyEmailScreenState extends State<VerifyEmailScreen> {
  String _otpCode = '';
  bool _verifying = false;
  bool _resending = false;
  int _cooldownSeconds = 0;
  Timer? _timer;
  String? _statusMessage;
  bool _isErrorStatus = false;

  @override
  void initState() {
    super.initState();
    final delivery = context.read<AuthProvider>().lastOtpDelivery;
    if (delivery != null) {
      final via = delivery['deliveredVia']?.toString() ?? '';
      if (via == 'smtp') {
        _statusMessage = null;
        _isErrorStatus = false;
        _startCooldown();
      } else if (via == 'not_configured' || via == 'failed') {
        _statusMessage = delivery['error']?.toString();
        _isErrorStatus = true;
      }
    }
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  void _startCooldown() {
    _timer?.cancel();
    setState(() => _cooldownSeconds = 60);
    _timer = Timer.periodic(const Duration(seconds: 1), (t) {
      if (!mounted) {
        t.cancel();
        return;
      }
      if (_cooldownSeconds <= 1) {
        t.cancel();
        setState(() => _cooldownSeconds = 0);
      } else {
        setState(() => _cooldownSeconds -= 1);
      }
    });
  }

  Future<void> _verify(LocaleProvider l10n) async {
    final err = InputValidator.validateOtp(_otpCode);
    if (err != null) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(err)));
      return;
    }
    setState(() => _verifying = true);
    final auth = context.read<AuthProvider>();
    final ok = await auth.verifyOtp('email', _otpCode.trim());
    if (!mounted) return;
    setState(() => _verifying = false);
    if (!ok) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(auth.errorMessage ?? l10n.tr('الرمز غير صحيح أو منتهي الصلاحية.', 'Invalid or expired code.'))),
      );
    }
  }

  Future<void> _resend(LocaleProvider l10n) async {
    if (_cooldownSeconds > 0 || _resending) return;
    setState(() => _resending = true);
    final auth = context.read<AuthProvider>();
    final res = await auth.sendOtp('email');
    if (!mounted) return;
    setState(() {
      _resending = false;
      final via = res?['deliveredVia']?.toString() ?? 'failed';
      _isErrorStatus = via == 'not_configured' || via == 'failed';
      _statusMessage = _isErrorStatus
          ? (res?['error']?.toString() ?? l10n.tr('تعذر إرسال الرمز، تحقق من إعدادات البريد.', 'Failed to send code.'))
          : l10n.tr('تم إرسال رمز تحقق جديد إلى بريدك الإلكتروني.', 'A new verification code has been sent to your email.');
    });
    if (!_isErrorStatus) _startCooldown();
  }

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();
    final l10n = context.watch<LocaleProvider>();
    final user = auth.user;
    if (user == null) return const SizedBox.shrink();

    return Scaffold(
      appBar: AppBar(
        title: Text(l10n.tr('تأكيد البريد الإلكتروني', 'Verify Email Address')),
        actions: [
          TextButton.icon(
            onPressed: l10n.toggleLocale,
            icon: const Icon(Icons.language, size: 18),
            label: Text(l10n.isArabic ? 'EN' : 'AR'),
          ),
        ],
      ),
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 440),
              child: DarbCard(
                padding: const EdgeInsets.all(22),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Center(
                      child: CircleAvatar(
                        radius: 30,
                        backgroundColor: AppTheme.yemeniGreen.withValues(alpha: 0.12),
                        child: const Icon(Icons.mark_email_read_outlined, color: AppTheme.yemeniGreen, size: 30),
                      ),
                    ),
                    const SizedBox(height: 16),
                    Text(
                      l10n.tr('تحقق من بريدك الإلكتروني لتفعيل حسابك', 'Verify Your Email to Activate Your Account'),
                      textAlign: TextAlign.center,
                      style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      l10n.tr(
                        'تم إرسال رمز تحقق مكون من 6 أرقام إلى:\n${user.email}\nيرجى إدخاله أدناه للمتابعة (تفقد الوارد أو الرسائل غير المرغوب فيها Spam).',
                        'A 6-digit verification code was sent to:\n${user.email}\nEnter it below to continue.',
                      ),
                      textAlign: TextAlign.center,
                      style: TextStyle(fontSize: 13, color: Theme.of(context).colorScheme.onSurfaceVariant),
                    ),
                    if (_statusMessage != null) ...[
                      const SizedBox(height: 14),
                      Container(
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: _isErrorStatus ? AppTheme.errorColor.withValues(alpha: 0.1) : AppTheme.yemeniGreen.withValues(alpha: 0.1),
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: Text(
                          _statusMessage!,
                          textAlign: TextAlign.center,
                          style: TextStyle(
                            fontSize: 12,
                            color: _isErrorStatus ? AppTheme.errorColor : AppTheme.yemeniGreen,
                          ),
                        ),
                      ),
                    ],
                    const SizedBox(height: 20),
                    DarbOtpInput(
                      autofocus: true,
                      onChanged: (v) => _otpCode = v,
                    ),
                    const SizedBox(height: 18),
                    SizedBox(
                      height: 52,
                      child: FilledButton(
                        onPressed: _verifying ? null : () => _verify(l10n),
                        child: _verifying
                            ? const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2))
                            : Text(l10n.tr('تأكيد الرمز وتفعيل الحساب', 'Verify & Activate Account')),
                      ),
                    ),
                    const SizedBox(height: 12),
                    OutlinedButton.icon(
                      onPressed: (_cooldownSeconds > 0 || _resending) ? null : () => _resend(l10n),
                      icon: const Icon(Icons.refresh, size: 18),
                      label: Text(
                        _cooldownSeconds > 0
                            ? l10n.tr('إعادة الإرسال بعد $_cooldownSeconds ثانية', 'Resend in ${_cooldownSeconds}s')
                            : l10n.tr('إعادة إرسال رمز التحقق', 'Resend Code'),
                      ),
                    ),
                    const SizedBox(height: 8),
                    TextButton.icon(
                      onPressed: auth.logout,
                      icon: const Icon(Icons.logout, size: 16),
                      label: Text(l10n.tr('تسجيل الخروج / تغيير البريد', 'Sign Out / Change Email')),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import '../../core/l10n/app_strings.dart';
import '../../core/providers/auth_provider.dart';
import '../../core/providers/marketplace_provider.dart';
import '../../core/security/input_validator.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/darb_widgets.dart';
import '../../core/widgets/location_picker.dart';
import '../provider/department_feed_screen.dart';
import '../provider/provider_studio_screen.dart';
import 'help_support_screen.dart';
import 'kyc_verification_screen.dart';

class ProfileSecurityScreen extends StatefulWidget {
  const ProfileSecurityScreen({super.key});

  @override
  State<ProfileSecurityScreen> createState() => _ProfileSecurityScreenState();
}

class _ProfileSecurityScreenState extends State<ProfileSecurityScreen> {
  final _nameCtrl = TextEditingController();
  final _phoneCtrl = TextEditingController();
  final _bioCtrl = TextEditingController();
  String _governorate = 'صنعاء';
  String _district = 'السبعين';
  String _city = 'صنعاء';

  @override
  void initState() {
    super.initState();
    final user = context.read<AuthProvider>().user;
    if (user != null) {
      _nameCtrl.text = user.fullName;
      _phoneCtrl.text = user.phone;
      _bioCtrl.text = user.bio;
      if (user.governorate.isNotEmpty) _governorate = user.governorate;
      if (user.district.isNotEmpty) _district = user.district;
      if (user.city.isNotEmpty) _city = user.city;
    }
    Future.microtask(() {
      if (mounted) context.read<MarketplaceProvider>().loadLocations();
    });
  }

  @override
  void dispose() {
    _nameCtrl.dispose();
    _phoneCtrl.dispose();
    _bioCtrl.dispose();
    super.dispose();
  }

  Future<void> _verifyChannelOtp(String channel, LocaleProvider l10n) async {
    final auth = context.read<AuthProvider>();
    final messenger = ScaffoldMessenger.of(context);
    final res = await auth.sendOtp(channel);
    if (!mounted || res == null) return;

    final via = res['deliveredVia']?.toString() ?? 'not_configured';
    final failed = via == 'not_configured' || via == 'failed';
    final errMsg = res['error']?.toString();
    String otpCode = '';

    await showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('${l10n.tr('توثيق الحساب عبر', 'Verify via')} ${channel.toUpperCase()}'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (failed)
              Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: AppTheme.errorColor.withValues(alpha: 0.1),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Text(
                  errMsg ?? l10n.tr('يرجى تهيئة إعدادات الإرسال في backend/.env.', 'Configure provider in backend/.env.'),
                  style: const TextStyle(color: AppTheme.errorColor, fontSize: 12),
                ),
              )
            else ...[
              Text(l10n.tr('تم إرسال رمز التحقق المكون من 6 أرقام. أدخله هنا:', 'OTP sent. Enter 6-digit code:')),
              const SizedBox(height: 12),
              DarbOtpInput(autofocus: true, onChanged: (v) => otpCode = v),
            ],
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: Text(l10n.tr('إغلاق', 'Close'))),
          if (!failed)
            FilledButton(
              onPressed: () async {
                final err = InputValidator.validateOtp(otpCode);
                if (err != null) {
                  ScaffoldMessenger.of(ctx).showSnackBar(SnackBar(content: Text(err)));
                  return;
                }
                final ok = await auth.verifyOtp(channel, otpCode.trim());
                if (!ctx.mounted) return;
                Navigator.pop(ctx);
                messenger.showSnackBar(
                  SnackBar(content: Text(ok ? l10n.tr('تم التوثيق بنجاح!', 'Verified!') : (auth.errorMessage ?? 'Error'))),
                );
              },
              child: Text(l10n.tr('تأكيد', 'Confirm')),
            ),
        ],
      ),
    );
  }

  Future<void> _setupMfaDialog(LocaleProvider l10n) async {
    final auth = context.read<AuthProvider>();
    final data = await auth.setupMfa();
    if (!mounted || data == null) return;
    final secret = data['secret'] as String;
    String totpCode = '';

    await showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(l10n.tr('تفعيل المصادقة الثنائية (MFA)', 'Enable TOTP MFA')),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Row(
              children: [
                Expanded(child: SelectableText(secret, style: const TextStyle(fontWeight: FontWeight.bold))),
                IconButton(
                  icon: const Icon(Icons.copy),
                  onPressed: () => Clipboard.setData(ClipboardData(text: secret)),
                ),
              ],
            ),
            const SizedBox(height: 12),
            DarbOtpInput(onChanged: (v) => totpCode = v),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: Text(l10n.tr('إلغاء', 'Cancel'))),
          FilledButton(
            onPressed: () async {
              final messenger = ScaffoldMessenger.of(context);
              final ok = await auth.enableMfa(totpCode.trim());
              if (!ctx.mounted) return;
              Navigator.pop(ctx);
              messenger.showSnackBar(SnackBar(content: Text(ok ? l10n.tr('تم تفعيل MFA', 'MFA Enabled') : 'Error')));
            },
            child: Text(l10n.tr('تفعيل', 'Enable')),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();
    final mp = context.watch<MarketplaceProvider>();
    final l10n = context.watch<LocaleProvider>();
    final user = auth.user;
    if (user == null) return const SizedBox.shrink();

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        DarbCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  CircleAvatar(
                    radius: 26,
                    backgroundColor: AppTheme.yemeniGreen.withValues(alpha: 0.14),
                    child: const Icon(Icons.person_outline, color: AppTheme.yemeniGreen),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Flexible(
                              child: Text(user.fullName, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
                            ),
                            if (user.hasBlueBadge) ...[
                              const SizedBox(width: 6),
                              const Icon(Icons.verified, size: 18, color: Colors.blue),
                            ] else if (user.isVerified) ...[
                              const SizedBox(width: 6),
                              const Icon(Icons.verified_user, size: 17, color: AppTheme.yemeniGreen),
                            ],
                          ],
                        ),
                        const SizedBox(height: 2),
                        Text(
                          '${user.email} • ${user.governorate.isNotEmpty ? user.governorate : user.city}',
                          style: TextStyle(fontSize: 12, color: Theme.of(context).colorScheme.onSurfaceVariant),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              Wrap(
                spacing: 6,
                runSpacing: 6,
                children: [
                  if (user.isProvider) ...[
                    DarbStatusChip(label: '${user.commitmentScore}% التزام', color: Colors.teal),
                    DarbStatusChip(label: '${user.completedOrdersCount} منجز', color: Colors.blueGrey),
                  ],
                  if (user.referralCode.isNotEmpty)
                    ActionChip(
                      avatar: const Icon(Icons.card_giftcard, size: 16, color: AppTheme.darbGold),
                      label: Text('${l10n.tr('كود الدعوة:', 'Invite:')} ${user.referralCode}', style: const TextStyle(fontSize: 11)),
                      onPressed: () {
                        Clipboard.setData(ClipboardData(text: user.referralCode));
                        ScaffoldMessenger.of(context).showSnackBar(
                          SnackBar(content: Text(l10n.tr('تم نسخ كود الدعوة الخاص بك!', 'Referral code copied!'))),
                        );
                      },
                    ),
                  ActionChip(
                    avatar: const Icon(Icons.favorite, size: 16, color: Colors.redAccent),
                    label: Text(l10n.tr('المفضلة المحفوظة', 'Favorites'), style: const TextStyle(fontSize: 11)),
                    onPressed: () async {
                      await mp.loadFavorites();
                      if (!context.mounted) return;
                      showModalBottomSheet(
                        context: context,
                        builder: (ctx) => Padding(
                          padding: const EdgeInsets.all(16),
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              Text(l10n.tr('المفضلة المحفوظة', 'Saved Favorites'),
                                  style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
                              const SizedBox(height: 10),
                              if (mp.favoriteItems.isEmpty)
                                Padding(
                                  padding: const EdgeInsets.symmetric(vertical: 24),
                                  child: Center(
                                    child: Text(l10n.tr('لا توجد عناصر مفضلة بعد.', 'No saved favorites yet.')),
                                  ),
                                )
                              else
                                ...mp.favoriteItems.map((fav) => ListTile(
                                      leading: Icon(
                                        fav['targetType'] == 'provider' ? Icons.person_pin : Icons.handyman_outlined,
                                        color: AppTheme.yemeniGreen,
                                      ),
                                      title: Text(fav['title']?.toString() ?? ''),
                                      subtitle: Text(fav['subtitle']?.toString() ?? ''),
                                      trailing: IconButton(
                                        icon: const Icon(Icons.delete_outline, color: Colors.redAccent),
                                        onPressed: () async {
                                          await mp.toggleFavorite(
                                            fav['targetType'].toString(),
                                            (fav['targetId'] as num).toInt(),
                                          );
                                          if (ctx.mounted) Navigator.pop(ctx);
                                        },
                                      ),
                                    )),
                            ],
                          ),
                        ),
                      );
                    },
                  ),
                ],
              ),
            ],
          ),
        ),

        // Dual-role Provider Hub + KYC (#55)
        DarbCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                l10n.tr('مركز مقدم الخدمة والاعتماد', 'Provider Workspace & Onboarding'),
                style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
              ),
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                runSpacing: 6,
                children: [
                  DarbStatusChip(
                    label: user.isProvider ? l10n.tr('مزود مفعل', 'Provider Enabled') : l10n.tr('طالب خدمة', 'Client Only'),
                    color: AppTheme.yemeniGreen,
                  ),
                  DarbStatusChip(
                    label: user.kycStatus == 'approved'
                        ? l10n.tr('معتمد من الإدارة', 'Approved')
                        : (user.kycStatus == 'pending'
                            ? l10n.tr('بانتظار موافقة الإدارة', 'Pending Review')
                            : l10n.tr('غير مكتمل', user.kycStatus)),
                    color: user.kycStatus == 'approved' ? AppTheme.successColor : AppTheme.darbGold,
                  ),
                  if (user.hasBlueBadge)
                    const DarbStatusChip(
                      label: 'الشارة الزرقاء',
                      icon: Icons.verified,
                      color: Colors.blue,
                    ),
                ],
              ),
              const SizedBox(height: 12),
              if (user.isProvider) ...[
                Row(
                  children: [
                    Expanded(
                      child: OutlinedButton.icon(
                        onPressed: () => Navigator.of(context).push(
                          MaterialPageRoute(
                            builder: (_) => Scaffold(
                              appBar: AppBar(title: Text(l10n.tr('طلبات القسم', 'Dept Feed'))),
                              body: const DepartmentFeedScreen(),
                            ),
                          ),
                        ),
                        icon: const Icon(Icons.campaign_outlined, size: 18),
                        label: Text(l10n.tr('طلبات القسم', 'Dept Feed')),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: OutlinedButton.icon(
                        onPressed: () => Navigator.of(context).push(
                          MaterialPageRoute(
                            builder: (_) => Scaffold(
                              appBar: AppBar(title: Text(l10n.tr('خدماتي واشتراكي', 'My Studio'))),
                              body: const ProviderStudioScreen(),
                            ),
                          ),
                        ),
                        icon: const Icon(Icons.storefront_outlined, size: 18),
                        label: Text(l10n.tr('استوديو المزود', 'Studio')),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
              ],
              FilledButton.tonalIcon(
                onPressed: () => Navigator.of(context).push(
                  MaterialPageRoute(builder: (_) => const KycVerificationScreen()),
                ),
                icon: const Icon(Icons.verified_user_outlined),
                label: Text(user.isProvider
                    ? l10n.tr('حالة الاعتماد ووثائق مقدم الخدمة', 'Provider Onboarding & Docs')
                    : l10n.tr('التحول لمقدم خدمة ورفع الوثائق', 'Become a Provider (Onboarding)')),
              ),
            ],
          ),
        ),

        // Appearance, Language, OTP & MFA (#54)
        DarbCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                l10n.tr('الأمان والمظهر واللغة', 'Security, Theme & Language'),
                style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
              ),
              const SizedBox(height: 10),
              Wrap(
                spacing: 8,
                runSpacing: 6,
                children: [
                  ActionChip(
                    avatar: Icon(user.emailVerified ? Icons.check_circle : Icons.email_outlined, size: 16),
                    label: Text(l10n.tr('توثيق Email', 'Verify Email')),
                    onPressed: () => _verifyChannelOtp('email', l10n),
                  ),
                  ActionChip(
                    avatar: Icon(user.phoneVerified ? Icons.check_circle : Icons.sms_outlined, size: 16),
                    label: Text(l10n.tr('توثيق SMS', 'Verify SMS')),
                    onPressed: () => _verifyChannelOtp('sms', l10n),
                  ),
                  ActionChip(
                    avatar: Icon(user.phoneVerified ? Icons.check_circle : Icons.chat_outlined, size: 16),
                    label: Text(l10n.tr('توثيق WhatsApp', 'Verify WhatsApp')),
                    onPressed: () => _verifyChannelOtp('whatsapp', l10n),
                  ),
                ],
              ),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: Text(l10n.tr('المصادقة متعددة العوامل (TOTP MFA)', 'Two-Factor Auth (MFA)')),
                value: user.mfaEnabled,
                onChanged: (v) => v ? _setupMfaDialog(l10n) : auth.disableMfa(),
              ),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: Text(l10n.tr('الوضع الليلي (Dark Mode)', 'Dark Mode')),
                value: l10n.isDarkMode,
                onChanged: l10n.setDarkMode,
              ),
              ListTile(
                contentPadding: EdgeInsets.zero,
                leading: const Icon(Icons.language),
                title: Text(l10n.tr('لغة التطبيق', 'App Language')),
                trailing: SegmentedButton<String>(
                  segments: const [
                    ButtonSegment(value: 'ar', label: Text('العربية')),
                    ButtonSegment(value: 'en', label: Text('EN')),
                  ],
                  selected: {l10n.locale.languageCode},
                  onSelectionChanged: (val) => l10n.setLocale(val.first),
                ),
              ),
            ],
          ),
        ),

        // Profile & Location
        DarbCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                l10n.tr('الموقع والملف الشخصي', 'Profile & Location'),
                style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
              ),
              const SizedBox(height: 10),
              TextField(controller: _nameCtrl, decoration: InputDecoration(labelText: l10n.tr('الاسم', 'Name'))),
              const SizedBox(height: 8),
              TextField(controller: _phoneCtrl, decoration: InputDecoration(labelText: l10n.tr('الهاتف', 'Phone'))),
              const SizedBox(height: 10),
              DarbLocationPicker(
                governorate: _governorate,
                district: _district,
                onChanged: (sel) => setState(() {
                  _governorate = sel.governorate;
                  _district = sel.district;
                  _city = sel.city;
                }),
              ),
              const SizedBox(height: 10),
              TextField(controller: _bioCtrl, maxLines: 2, decoration: InputDecoration(labelText: l10n.tr('نبذة', 'Bio'))),
              const SizedBox(height: 14),
              SizedBox(
                height: 50,
                child: FilledButton(
                  onPressed: () async {
                    final messenger = ScaffoldMessenger.of(context);
                    final ok = await auth.updateProfile(
                      fullName: _nameCtrl.text.trim(),
                      phone: _phoneCtrl.text.trim(),
                      bio: _bioCtrl.text.trim(),
                      governorate: _governorate,
                      district: _district,
                      city: _city,
                      latitude: mp.currentLat,
                      longitude: mp.currentLng,
                    );
                    if (!mounted) return;
                    messenger.showSnackBar(
                      SnackBar(content: Text(ok ? l10n.tr('تم حفظ التعديلات', 'Profile updated') : 'Error')),
                    );
                  },
                  child: Text(l10n.tr('حفظ التعديلات', 'Save Changes')),
                ),
              ),
            ],
          ),
        ),

        // Help & Support (#48) + Logout
        DarbCard(
          onTap: () => Navigator.of(context).push(
            MaterialPageRoute(builder: (_) => const HelpSupportScreen()),
          ),
          child: Row(
            children: [
              const Icon(Icons.help_outline_rounded, color: AppTheme.yemeniGreen),
              const SizedBox(width: 12),
              Expanded(
                child: Text(
                  l10n.tr('المساعدة والدعم والأسئلة الشائعة', 'Help, Support & FAQs'),
                  style: const TextStyle(fontWeight: FontWeight.w700),
                ),
              ),
              const Icon(Icons.chevron_right),
            ],
          ),
        ),
        const SizedBox(height: 4),
        SizedBox(
          height: 48,
          child: OutlinedButton.icon(
            style: OutlinedButton.styleFrom(foregroundColor: AppTheme.errorColor),
            onPressed: () async {
              context.read<MarketplaceProvider>().stopRealtime();
              await auth.logout();
            },
            icon: const Icon(Icons.logout),
            label: Text(l10n.tr('تسجيل الخروج الآمن', 'Secure Logout')),
          ),
        ),
        const SizedBox(height: 8),
        SizedBox(
          height: 44,
          child: TextButton.icon(
            style: TextButton.styleFrom(foregroundColor: AppTheme.errorColor),
            onPressed: () {
              final pwdCtrl = TextEditingController();
              final reasonCtrl = TextEditingController();
              showDialog(
                context: context,
                builder: (ctx) => AlertDialog(
                  title: Text(l10n.tr('حذف الحساب نهائياً', 'Delete Account Permanently')),
                  content: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        l10n.tr(
                          'سيتم إيقاف حسابك وإخفاء بياناتك الشخصية بشكل دائم مع حفظ سجلات العمليات الموثقة. أدخل كلمة المرور للتأكيد.',
                          'Your account will be permanently deactivated and personal info anonymized. Enter your password to confirm.',
                        ),
                        style: const TextStyle(fontSize: 12),
                      ),
                      const SizedBox(height: 12),
                      TextField(
                        controller: pwdCtrl,
                        obscureText: true,
                        decoration: InputDecoration(labelText: l10n.tr('كلمة المرور الحالية', 'Current Password')),
                      ),
                      const SizedBox(height: 8),
                      TextField(
                        controller: reasonCtrl,
                        decoration: InputDecoration(labelText: l10n.tr('السبب (اختياري)', 'Reason (optional)')),
                      ),
                    ],
                  ),
                  actions: [
                    TextButton(onPressed: () => Navigator.pop(ctx), child: Text(l10n.tr('إلغاء', 'Cancel'))),
                    FilledButton(
                      style: FilledButton.styleFrom(backgroundColor: AppTheme.errorColor),
                      onPressed: () async {
                        if (pwdCtrl.text.trim().isEmpty) return;
                        final messenger = ScaffoldMessenger.of(context);
                        final mp = context.read<MarketplaceProvider>();
                        final ok = await auth.deleteAccount(
                          password: pwdCtrl.text.trim(),
                          reason: reasonCtrl.text.trim(),
                        );
                        if (!ctx.mounted) return;
                        if (ok) {
                          mp.stopRealtime();
                          Navigator.pop(ctx);
                        } else {
                          messenger.showSnackBar(
                            SnackBar(content: Text(auth.errorMessage ?? l10n.tr('تعذر حذف الحساب', 'Delete failed'))),
                          );
                        }
                      },
                      child: Text(l10n.tr('تأكيد الحذف النهائي', 'Confirm Delete')),
                    ),
                  ],
                ),
              );
            },
            icon: const Icon(Icons.delete_forever_outlined, size: 18),
            label: Text(l10n.tr('حذف الحساب نهائياً', 'Delete Account Permanently')),
          ),
        ),
      ],
    );
  }
}

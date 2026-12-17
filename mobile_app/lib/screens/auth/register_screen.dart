import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../core/l10n/app_strings.dart';
import '../../core/providers/auth_provider.dart';
import '../../core/providers/marketplace_provider.dart';
import '../../core/security/input_validator.dart';
import '../../core/widgets/location_picker.dart';

class RegisterScreen extends StatefulWidget {
  const RegisterScreen({super.key});

  @override
  State<RegisterScreen> createState() => _RegisterScreenState();
}

class _RegisterScreenState extends State<RegisterScreen> {
  final _formKey = GlobalKey<FormState>();
  final _nameController = TextEditingController();
  final _emailController = TextEditingController();
  final _phoneController = TextEditingController();
  final _passwordController = TextEditingController();
  final _confirmPasswordController = TextEditingController();
  final _specialtyController = TextEditingController();
  final _referralController = TextEditingController();
  String _governorate = 'صنعاء';
  String _district = 'السبعين';
  String _city = 'صنعاء';
  bool _enableProvider = false;
  final Set<int> _selectedCatIds = {};
  bool _obscurePassword = true;

  @override
  void initState() {
    super.initState();
    Future.microtask(() {
      if (!mounted) return;
      final mp = context.read<MarketplaceProvider>();
      mp.loadCategories();
      mp.loadLocations();
    });
  }

  @override
  void dispose() {
    _nameController.dispose();
    _emailController.dispose();
    _phoneController.dispose();
    _passwordController.dispose();
    _confirmPasswordController.dispose();
    _specialtyController.dispose();
    _referralController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    final auth = context.read<AuthProvider>();
    final mp = context.read<MarketplaceProvider>();
    final l10n = context.read<LocaleProvider>();

    final ok = await auth.register(
      fullName: _nameController.text.trim(),
      email: _emailController.text.trim(),
      phone: _phoneController.text.trim(),
      password: _passwordController.text,
      enableProvider: _enableProvider,
      categoryIds: _selectedCatIds.toList(),
      specialty: _enableProvider ? _specialtyController.text.trim() : '',
      governorate: _governorate,
      district: _district,
      city: _city,
      latitude: mp.currentLat,
      longitude: mp.currentLng,
      preferredLang: l10n.locale.languageCode,
      referralCode: _referralController.text.trim(),
    );
    if (ok && mounted) {
      Navigator.of(context).popUntil((route) => route.isFirst);
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();
    final mp = context.watch<MarketplaceProvider>();
    final l10n = context.watch<LocaleProvider>();
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(title: Text(l10n.tr('إنشاء حساب جديد في درب', 'Create DARB Account'))),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(20),
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 460),
              child: Form(
                key: _formKey,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    if (auth.errorMessage != null) ...[
                      Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: theme.colorScheme.errorContainer,
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Text(auth.errorMessage!, style: TextStyle(color: theme.colorScheme.onErrorContainer)),
                      ),
                      const SizedBox(height: 14),
                    ],
                    TextFormField(
                      controller: _nameController,
                      validator: (v) => InputValidator.validateRequired(v, l10n.tr('الاسم الكامل', 'Full Name')),
                      decoration: InputDecoration(
                        labelText: l10n.tr('الاسم الكامل', 'Full Name'),
                        prefixIcon: const Icon(Icons.badge_outlined),
                      ),
                    ),
                    const SizedBox(height: 12),
                    TextFormField(
                      controller: _emailController,
                      keyboardType: TextInputType.emailAddress,
                      validator: InputValidator.validateEmail,
                      decoration: InputDecoration(
                        labelText: l10n.tr('البريد الإلكتروني', 'Email'),
                        prefixIcon: const Icon(Icons.email_outlined),
                      ),
                    ),
                    const SizedBox(height: 12),
                    TextFormField(
                      controller: _phoneController,
                      keyboardType: TextInputType.phone,
                      validator: InputValidator.validatePhone,
                      decoration: InputDecoration(
                        labelText: l10n.tr('رقم الهاتف (للـ SMS وواتساب)', 'Phone Number (SMS / WhatsApp)'),
                        prefixIcon: const Icon(Icons.phone_outlined),
                      ),
                    ),
                    const SizedBox(height: 12),
                    DarbLocationPicker(
                      governorate: _governorate,
                      district: _district,
                      onChanged: (sel) => setState(() {
                        _governorate = sel.governorate;
                        _district = sel.district;
                        _city = sel.city;
                      }),
                    ),
                    const SizedBox(height: 12),
                    TextFormField(
                      controller: _passwordController,
                      obscureText: _obscurePassword,
                      validator: (v) => InputValidator.validatePassword(v, enforceStrength: true),
                      decoration: InputDecoration(
                        labelText: l10n.tr('كلمة المرور القوية', 'Strong Password'),
                        helperText: l10n.tr('8+ أحرف، حرف كبير وصغير، رقم ورمز خاص', '8+ chars, upper, lower, digit & symbol'),
                        prefixIcon: const Icon(Icons.lock_outline),
                        suffixIcon: IconButton(
                          icon: Icon(_obscurePassword ? Icons.visibility : Icons.visibility_off),
                          onPressed: () => setState(() => _obscurePassword = !_obscurePassword),
                        ),
                      ),
                    ),
                    const SizedBox(height: 12),
                    TextFormField(
                      controller: _confirmPasswordController,
                      obscureText: _obscurePassword,
                      validator: (v) {
                        if (v != _passwordController.text) {
                          return l10n.tr('كلمتا المرور غير متطابقتين', 'Passwords do not match');
                        }
                        return null;
                      },
                      decoration: InputDecoration(
                        labelText: l10n.tr('تأكيد كلمة المرور', 'Confirm Password'),
                        prefixIcon: const Icon(Icons.lock_reset_outlined),
                      ),
                    ),
                    const SizedBox(height: 12),
                    TextFormField(
                      controller: _referralController,
                      textCapitalization: TextCapitalization.characters,
                      decoration: InputDecoration(
                        labelText: l10n.tr('كود الدعوة / الإحالة (اختياري)', 'Referral Code (Optional)'),
                        prefixIcon: const Icon(Icons.card_giftcard_outlined),
                      ),
                    ),
                    const SizedBox(height: 12),
                    SwitchListTile(
                      contentPadding: EdgeInsets.zero,
                      title: Text(l10n.tr('تفعيل تقديم الخدمات أيضاً في نفس الحساب', 'Also offer services on this account')),
                      subtitle: Text(l10n.tr('يمكنك تفعيلها لاحقاً في أي وقت', 'You can enable this anytime later')),
                      value: _enableProvider,
                      onChanged: (v) => setState(() => _enableProvider = v),
                    ),
                    if (_enableProvider) ...[
                      TextFormField(
                        controller: _specialtyController,
                        validator: (v) => _enableProvider
                            ? InputValidator.validateRequired(v, l10n.tr('التخصص', 'Specialty'))
                            : null,
                        decoration: InputDecoration(
                          labelText: l10n.tr('تخصصك المهني', 'Your Specialty'),
                          prefixIcon: const Icon(Icons.work_outline),
                        ),
                      ),
                      const SizedBox(height: 10),
                      Text(l10n.tr('اختر الأقسام التي تقدم فيها خدماتك:', 'Select your departments:'),
                          style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13)),
                      const SizedBox(height: 6),
                      Wrap(
                        spacing: 6,
                        runSpacing: 4,
                        children: mp.categories.map((c) {
                          final selected = _selectedCatIds.contains(c.id);
                          return FilterChip(
                            label: Text(c.localizedName(l10n.isArabic), style: const TextStyle(fontSize: 12)),
                            selected: selected,
                            onSelected: (val) => setState(() {
                              if (val) {
                                _selectedCatIds.add(c.id);
                              } else {
                                _selectedCatIds.remove(c.id);
                              }
                            }),
                          );
                        }).toList(),
                      ),
                    ],
                    const SizedBox(height: 20),
                    FilledButton(
                      style: FilledButton.styleFrom(padding: const EdgeInsets.symmetric(vertical: 14)),
                      onPressed: auth.isLoading ? null : _submit,
                      child: auth.isLoading
                          ? const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2))
                          : Text(l10n.tr('إنشاء الحساب', 'Create Account')),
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

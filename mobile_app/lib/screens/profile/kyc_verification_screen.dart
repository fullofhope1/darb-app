import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../core/l10n/app_strings.dart';
import '../../core/providers/auth_provider.dart';
import '../../core/providers/marketplace_provider.dart';
import '../../core/security/input_validator.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/file_picker_helper.dart';
import '../../core/widgets/darb_widgets.dart';
import '../../core/widgets/location_picker.dart';

class KycVerificationScreen extends StatefulWidget {
  const KycVerificationScreen({super.key});

  @override
  State<KycVerificationScreen> createState() => _KycVerificationScreenState();
}

class _KycVerificationScreenState extends State<KycVerificationScreen> {
  int _step = 0;
  String _docType = 'national_id';
  String _workMode = 'both';
  int _experienceYears = 2;
  int? _kycDocMediaId;
  String _uploadedFileName = '';
  bool _uploading = false;
  final _specialtyCtrl = TextEditingController();
  final _bioCtrl = TextEditingController();
  final _docNumCtrl = TextEditingController();
  final _notesCtrl = TextEditingController();
  final Set<int> _selectedCats = {};
  String _governorate = 'صنعاء';
  String _district = 'السبعين';
  String _city = 'صنعاء';

  @override
  void initState() {
    super.initState();
    final user = context.read<AuthProvider>().user;
    if (user != null) {
      _specialtyCtrl.text = user.specialty;
      _bioCtrl.text = user.bio;
      _workMode = user.workMode;
      _experienceYears = user.experienceYears;
      _selectedCats.addAll(user.categoryIds);
      if (user.kycDocType.isNotEmpty) _docType = user.kycDocType;
      if (user.governorate.isNotEmpty) _governorate = user.governorate;
      if (user.district.isNotEmpty) _district = user.district;
      if (user.city.isNotEmpty) _city = user.city;
      if (user.kycStatus == 'pending' || user.kycStatus == 'approved' || user.kycStatus == 'rejected') {
        _step = 2;
      }
    }
    Future.microtask(() {
      if (!mounted) return;
      final mp = context.read<MarketplaceProvider>();
      mp.loadCategories();
      mp.loadLocations();
    });
  }

  @override
  void dispose() {
    _specialtyCtrl.dispose();
    _bioCtrl.dispose();
    _docNumCtrl.dispose();
    _notesCtrl.dispose();
    super.dispose();
  }

  (String, Color, IconData) _kycStatusInfo(String status, LocaleProvider l10n) {
    switch (status) {
      case 'approved':
        return (l10n.tr('معتمد ومفعل كمقدم خدمة', 'Approved Provider'), AppTheme.successColor, Icons.verified_user);
      case 'pending':
        return (l10n.tr('قيد المراجعة الدقيقة من الإدارة', 'Pending Admin Review'), AppTheme.darbGold, Icons.hourglass_top);
      case 'rejected':
        return (l10n.tr('مرفوض — يرجى تعديل البيانات والوثائق', 'Rejected — Resubmit'), AppTheme.errorColor, Icons.error_outline);
      default:
        return (l10n.tr('لم يتم التقديم بعد', 'Not Submitted'), Colors.grey, Icons.shield_outlined);
    }
  }

  Future<void> _pickAndUploadDoc(LocaleProvider l10n) async {
    final picked = await pickSecureUploadFile();
    if (picked == null || !mounted) return;
    setState(() => _uploading = true);
    final mp = context.read<MarketplaceProvider>();
    final messenger = ScaffoldMessenger.of(context);
    final mediaId = await mp.uploadSecureMedia(
      purpose: 'kyc_doc',
      originalName: picked.name,
      base64Data: picked.base64Data,
    );
    if (!mounted) return;
    setState(() {
      _uploading = false;
      if (mediaId != null) {
        _kycDocMediaId = mediaId;
        _uploadedFileName = picked.name;
      }
    });
    messenger.showSnackBar(
      SnackBar(
        content: Text(mediaId != null
            ? l10n.tr('تم رفع الوثيقة بأمان: ${picked.name}', 'Uploaded: ${picked.name}')
            : (mp.errorMessage ?? 'Upload error')),
      ),
    );
  }

  Future<void> _submitKyc() async {
    final l10n = context.read<LocaleProvider>();
    final auth = context.read<AuthProvider>();
    final mp = context.read<MarketplaceProvider>();

    final specErr = InputValidator.validateRequired(_specialtyCtrl.text, l10n.tr('التخصص', 'Specialty'));
    final docErr = InputValidator.validateRequired(_docNumCtrl.text, l10n.tr('رقم الوثيقة', 'Document Number'));
    if (specErr != null || (docErr != null && _kycDocMediaId == null) || _selectedCats.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(specErr ?? docErr ?? l10n.tr('اختر قسماً واحداً على الأقل', 'Select at least one category')),
        ),
      );
      return;
    }

    final ok = await auth.submitProviderOnboarding(
      specialty: _specialtyCtrl.text.trim(),
      bio: _bioCtrl.text.trim(),
      categoryIds: _selectedCats.toList(),
      workMode: _workMode,
      experienceYears: _experienceYears,
      governorate: _governorate,
      district: _district,
      city: _city,
      latitude: mp.currentLat,
      longitude: mp.currentLng,
      kycDocType: _docType,
      kycDocNumber: _docNumCtrl.text.trim(),
      kycNotes: _notesCtrl.text.trim(),
      kycDocMediaId: _kycDocMediaId,
    );
    if (!mounted) return;
    if (ok) {
      setState(() => _step = 2);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(l10n.tr('تم إرسال طلب الانضمام للمراجعة الإدارية!', 'Application submitted for review!'))),
      );
    } else {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(auth.errorMessage ?? 'Error')),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();
    final mp = context.watch<MarketplaceProvider>();
    final l10n = context.watch<LocaleProvider>();
    final user = auth.user;
    if (user == null) return const SizedBox.shrink();

    final kycInfo = _kycStatusInfo(user.kycStatus, l10n);
    final docTypes = [
      ('national_id', l10n.tr('البطاقة الشخصية / الهوية الوطنية', 'National ID Card'), Icons.badge_outlined),
      ('passport', l10n.tr('جواز السفر', 'Passport'), Icons.book_outlined),
      ('commercial_register', l10n.tr('السجل التجاري / مزاولة مهنة', 'Commercial / Practice License'), Icons.business_outlined),
    ];

    return Scaffold(
      appBar: AppBar(title: Text(l10n.tr('التحقق من الهوية والتوثيق (KYC)', 'Identity & KYC Verification'))),
      body: Stepper(
        currentStep: _step,
        onStepTapped: (i) => setState(() => _step = i),
        controlsBuilder: (context, details) => const SizedBox.shrink(),
        steps: [
          Step(
            isActive: _step >= 0,
            title: Text(l10n.tr('1. اختيار نوع الوثيقة', '1. Select Document Type')),
            content: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  l10n.tr(
                    'التوثيق مطلوب للنشر في الأقسام الحساسة (الطبية، القانونية، الهندسية) ويرفع موثوقية حسابك.',
                    'Verification is required for sensitive fields (medical, legal, engineering) and builds trust.',
                  ),
                  style: TextStyle(fontSize: 12, color: Theme.of(context).colorScheme.onSurfaceVariant),
                ),
                const SizedBox(height: 12),
                ...docTypes.map((dt) => Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: DarbCard(
                        margin: EdgeInsets.zero,
                        onTap: () => setState(() => _docType = dt.$1),
                        child: Row(
                          children: [
                            Icon(dt.$3, color: _docType == dt.$1 ? AppTheme.yemeniGreen : null),
                            const SizedBox(width: 12),
                            Expanded(child: Text(dt.$2, style: const TextStyle(fontWeight: FontWeight.w600))),
                            if (_docType == dt.$1) const Icon(Icons.check_circle, color: AppTheme.yemeniGreen),
                          ],
                        ),
                      ),
                    )),
                const SizedBox(height: 10),
                SizedBox(
                  height: 48,
                  child: FilledButton(
                    onPressed: () => setState(() => _step = 1),
                    child: Text(l10n.tr('التالي: بيانات التخصص والوثيقة', 'Next: Details')),
                  ),
                ),
              ],
            ),
          ),
          Step(
            isActive: _step >= 1,
            title: Text(l10n.tr('2. التخصص والوثيقة', '2. Specialty & Document Info')),
            content: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                TextField(
                  controller: _specialtyCtrl,
                  decoration: InputDecoration(labelText: l10n.tr('التخصص المهني', 'Specialty')),
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: DropdownButtonFormField<String>(
                        initialValue: _workMode,
                        decoration: InputDecoration(labelText: l10n.tr('نمط العمل', 'Work Mode')),
                        items: [
                          DropdownMenuItem(value: 'both', child: Text(l10n.tr('حضوري وعن بُعد', 'Both'))),
                          DropdownMenuItem(value: 'onsite', child: Text(l10n.tr('حضوري ميداني', 'On-site'))),
                          DropdownMenuItem(value: 'remote', child: Text(l10n.tr('عن بُعد فقط', 'Remote'))),
                        ],
                        onChanged: (v) {
                          if (v != null) setState(() => _workMode = v);
                        },
                      ),
                    ),
                    const SizedBox(width: 8),
                    SizedBox(
                      width: 110,
                      child: DropdownButtonFormField<int>(
                        initialValue: [1, 2, 3, 5, 10].contains(_experienceYears) ? _experienceYears : 2,
                        decoration: InputDecoration(labelText: l10n.tr('الخبرة', 'Years')),
                        items: const [1, 2, 3, 5, 10]
                            .map((y) => DropdownMenuItem(value: y, child: Text('$y+ سنوات')))
                            .toList(),
                        onChanged: (v) {
                          if (v != null) setState(() => _experienceYears = v);
                        },
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: _docNumCtrl,
                  decoration: InputDecoration(
                    labelText: l10n.tr('رقم الوثيقة الرسمي (مشفر عند الحفظ)', 'Official Document Number (Encrypted)'),
                  ),
                ),
                const SizedBox(height: 10),
                OutlinedButton.icon(
                  onPressed: _uploading ? null : () => _pickAndUploadDoc(l10n),
                  icon: Icon(_kycDocMediaId != null ? Icons.check_circle : Icons.upload_file_outlined),
                  label: Text(_uploading
                      ? l10n.tr('جاري رفع الوثيقة...', 'Uploading...')
                      : (_uploadedFileName.isNotEmpty
                          ? '${l10n.tr('تم إرفاق:', 'Attached:')} $_uploadedFileName'
                          : l10n.tr('إرفاق صورة الوثيقة أو PDF (اختياري)', 'Attach ID Image or PDF (Optional)'))),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: _notesCtrl,
                  maxLines: 2,
                  decoration: InputDecoration(labelText: l10n.tr('ملاحظات أو خبرة مهنية', 'Experience / Notes')),
                ),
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
                Text(l10n.tr('اختر الأقسام التي تقدم فيها خدماتك:', 'Select your departments:'),
                    style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 12)),
                const SizedBox(height: 6),
                Wrap(
                  spacing: 6,
                  runSpacing: 4,
                  children: mp.categories.map((c) {
                    final selected = _selectedCats.contains(c.id);
                    return FilterChip(
                      label: Text(
                        '${c.localizedName(l10n.isArabic)}${c.isSensitive ? ' (موثق)' : ''}',
                        style: const TextStyle(fontSize: 11),
                      ),
                      selected: selected,
                      onSelected: (val) => setState(() => val ? _selectedCats.add(c.id) : _selectedCats.remove(c.id)),
                    );
                  }).toList(),
                ),
                const SizedBox(height: 14),
                SizedBox(
                  height: 50,
                  child: FilledButton.icon(
                    onPressed: auth.isLoading ? null : _submitKyc,
                    icon: const Icon(Icons.verified_user_outlined),
                    label: Text(l10n.tr('إرسال للمراجعة والاعتماد', 'Submit Onboarding Application')),
                  ),
                ),
              ],
            ),
          ),
          Step(
            isActive: _step >= 2,
            title: Text(l10n.tr('3. حالة التوثيق', '3. Verification Status')),
            content: DarbCard(
              margin: EdgeInsets.zero,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      Icon(kycInfo.$3, color: kycInfo.$2, size: 28),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Text(kycInfo.$1, style: TextStyle(fontWeight: FontWeight.w800, color: kycInfo.$2)),
                      ),
                    ],
                  ),
                  if (user.kycRejectionReason.isNotEmpty) ...[
                    const SizedBox(height: 10),
                    Text(
                      '${l10n.tr('سبب الرفض', 'Rejection Reason')}: ${user.kycRejectionReason}',
                      style: const TextStyle(color: AppTheme.errorColor, fontSize: 13),
                    ),
                  ],
                  const SizedBox(height: 12),
                  OutlinedButton(
                    onPressed: () => setState(() => _step = 0),
                    child: Text(l10n.tr('تحديث بيانات التوثيق', 'Update KYC Information')),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

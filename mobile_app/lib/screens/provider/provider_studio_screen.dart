import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import '../../core/l10n/app_strings.dart';
import '../../core/models/models.dart';
import '../../core/providers/auth_provider.dart';
import '../../core/providers/marketplace_provider.dart';
import '../../core/security/input_validator.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/file_picker_helper.dart';
import '../../core/widgets/darb_widgets.dart';
import '../../core/widgets/location_picker.dart';

class ProviderStudioScreen extends StatefulWidget {
  const ProviderStudioScreen({super.key});

  @override
  State<ProviderStudioScreen> createState() => _ProviderStudioScreenState();
}

class _ProviderStudioScreenState extends State<ProviderStudioScreen> {
  List<PortfolioItemModel> _portfolio = [];

  @override
  void initState() {
    super.initState();
    Future.microtask(_loadAll);
  }

  Future<void> _loadAll() async {
    if (!mounted) return;
    final user = context.read<AuthProvider>().user;
    final mp = context.read<MarketplaceProvider>();
    await Future.wait([
      mp.loadCategories(),
      mp.loadLocations(),
      mp.loadBusinessData(),
      mp.loadMyCategoryProposals(),
      if (user != null) mp.loadServices(providerId: user.id),
    ]);
    if (user != null && mounted) {
      try {
        final full = await mp.getProviderProfile(user.id);
        final rawPort = full['portfolio'] as List<dynamic>? ?? const [];
        if (mounted) {
          setState(() {
            _portfolio = rawPort.map((e) => PortfolioItemModel.fromJson(e as Map<String, dynamic>)).toList();
          });
        }
      } catch (_) {}
    }
  }

  void _showAddServiceDialog(LocaleProvider l10n, {ServiceModel? existing}) {
    final mp = context.read<MarketplaceProvider>();
    if (mp.categories.isEmpty) return;

    final formKey = GlobalKey<FormState>();
    final hasValidCat = existing != null && mp.categories.any((c) => c.id == existing.categoryId);
    int categoryId = hasValidCat ? existing.categoryId : mp.categories.first.id;
    String governorate = (existing != null && existing.governorate.isNotEmpty) ? existing.governorate : 'صنعاء';
    String district = (existing != null && existing.district.isNotEmpty) ? existing.district : 'السبعين';
    String city = (existing != null && existing.city.isNotEmpty) ? existing.city : 'صنعاء';
    String pricingType = existing?.pricingType ?? 'fixed';
    String currency = existing?.currency ?? 'YER';
    String deliveryMode = existing?.deliveryMode ?? 'both';
    final titleCtrl = TextEditingController(text: existing?.title ?? '');
    final descCtrl = TextEditingController(text: existing?.description ?? '');
    final priceCtrl = TextEditingController(text: existing != null ? existing.price.toStringAsFixed(0) : '5000');
    final durationCtrl = TextEditingController(text: existing?.durationLabel ?? l10n.tr('يومان', '2 days'));

    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlgState) => AlertDialog(
          title: Text(existing != null
              ? l10n.tr('تعديل الخدمة', 'Edit Service')
              : l10n.tr('إضافة خدمة جديدة', 'Add New Service')),
          content: Form(
            key: formKey,
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  DropdownButtonFormField<int>(
                    initialValue: categoryId,
                    isExpanded: true,
                    decoration: InputDecoration(labelText: l10n.tr('القسم', 'Department')),
                    items: mp.categories
                        .map((c) => DropdownMenuItem(value: c.id, child: Text(c.localizedName(l10n.isArabic), overflow: TextOverflow.ellipsis)))
                        .toList(),
                    onChanged: (v) {
                      if (v != null) setDlgState(() => categoryId = v);
                    },
                  ),
                  const SizedBox(height: 10),
                  DropdownButtonFormField<String>(
                    initialValue: deliveryMode,
                    isExpanded: true,
                    decoration: InputDecoration(labelText: l10n.tr('نطاق تقديم الخدمة', 'Delivery Mode')),
                    items: [
                      DropdownMenuItem(value: 'both', child: Text(l10n.tr('حضوري وعن بُعد', 'Both On-site & Remote'))),
                      DropdownMenuItem(value: 'onsite', child: Text(l10n.tr('حضوري ميداني', 'On-site Only'))),
                      DropdownMenuItem(value: 'remote', child: Text(l10n.tr('عن بُعد (أونلاين)', 'Remote Only'))),
                    ],
                    onChanged: (v) {
                      if (v != null) setDlgState(() => deliveryMode = v);
                    },
                  ),
                  const SizedBox(height: 10),
                  TextFormField(
                    controller: titleCtrl,
                    validator: (v) => InputValidator.validateRequired(v, l10n.tr('العنوان', 'Title')),
                    decoration: InputDecoration(labelText: l10n.tr('عنوان الخدمة', 'Service Title')),
                  ),
                  const SizedBox(height: 10),
                  TextFormField(
                    controller: descCtrl,
                    maxLines: 3,
                    validator: (v) => InputValidator.validateRequired(v, l10n.tr('الوصف', 'Description')),
                    decoration: InputDecoration(labelText: l10n.tr('تفاصيل الخدمة', 'Description')),
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        child: DropdownButtonFormField<String>(
                          initialValue: pricingType,
                          isExpanded: true,
                          decoration: InputDecoration(labelText: l10n.tr('التسعير', 'Pricing')),
                          items: [
                            DropdownMenuItem(value: 'fixed', child: Text(l10n.tr('ثابت', 'Fixed'))),
                            DropdownMenuItem(value: 'negotiable', child: Text(l10n.tr('تفاوض', 'Negotiable'))),
                            DropdownMenuItem(value: 'inspection', child: Text(l10n.tr('معاينة', 'Inspection'))),
                          ],
                          onChanged: (v) {
                            if (v != null) setDlgState(() => pricingType = v);
                          },
                        ),
                      ),
                      const SizedBox(width: 8),
                      SizedBox(
                        width: 96,
                        child: DropdownButtonFormField<String>(
                          initialValue: currency,
                          isExpanded: true,
                          decoration: InputDecoration(labelText: l10n.tr('العملة', 'Currency')),
                          items: const [
                            DropdownMenuItem(value: 'YER', child: Text('YER')),
                            DropdownMenuItem(value: 'SAR', child: Text('SAR')),
                            DropdownMenuItem(value: 'USD', child: Text('USD')),
                          ],
                          onChanged: (v) {
                            if (v != null) setDlgState(() => currency = v);
                          },
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        child: TextFormField(
                          controller: priceCtrl,
                          keyboardType: TextInputType.number,
                          decoration: InputDecoration(labelText: l10n.tr('السعر المبدئي', 'Price')),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: TextFormField(
                          controller: durationCtrl,
                          decoration: InputDecoration(labelText: l10n.tr('المدة', 'Duration')),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  if (deliveryMode == 'remote')
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: AppTheme.yemeniGreen.withValues(alpha: 0.10),
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Row(
                        children: [
                          const Icon(Icons.public, size: 18, color: AppTheme.yemeniGreen),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              l10n.tr(
                                'خدمة أونلاين عن بُعد — متاحة للعملاء من جميع المناطق دون الحاجة لموقع جغرافي.',
                                'Remote online service — available everywhere without physical location.',
                              ),
                              style: const TextStyle(fontSize: 12),
                            ),
                          ),
                        ],
                      ),
                    )
                  else
                    DarbLocationPicker(
                      governorate: governorate,
                      district: district,
                      showGpsButton: false,
                      onChanged: (sel) => setDlgState(() {
                        governorate = sel.governorate;
                        district = sel.district;
                        city = sel.city;
                      }),
                    ),
                ],
              ),
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: Text(l10n.tr('إلغاء', 'Cancel'))),
            FilledButton(
              onPressed: () async {
                if (!formKey.currentState!.validate()) return;
                final messenger = ScaffoldMessenger.of(context);
                final effectiveGov = deliveryMode == 'remote' ? '' : governorate;
                final effectiveDist = deliveryMode == 'remote' ? '' : district;
                final effectiveCity = deliveryMode == 'remote' ? '' : city;
                final ok = existing != null
                    ? await mp.updateService(
                        serviceId: existing.id,
                        categoryId: categoryId,
                        title: titleCtrl.text.trim(),
                        description: descCtrl.text.trim(),
                        pricingType: pricingType,
                        currency: currency,
                        deliveryMode: deliveryMode,
                        price: double.tryParse(priceCtrl.text.trim()) ?? 0,
                        durationLabel: durationCtrl.text.trim(),
                        governorate: effectiveGov,
                        district: effectiveDist,
                        city: effectiveCity,
                      )
                    : await mp.createService(
                        categoryId: categoryId,
                        title: titleCtrl.text.trim(),
                        description: descCtrl.text.trim(),
                        pricingType: pricingType,
                        currency: currency,
                        deliveryMode: deliveryMode,
                        price: double.tryParse(priceCtrl.text.trim()) ?? 0,
                        durationLabel: durationCtrl.text.trim(),
                        governorate: effectiveGov,
                        district: effectiveDist,
                        city: effectiveCity,
                      );
                if (!ctx.mounted) return;
                Navigator.pop(ctx);
                if (ok) {
                  await _loadAll();
                  messenger.showSnackBar(
                    SnackBar(
                      content: Text(existing != null
                          ? l10n.tr('تم تحديث الخدمة بنجاح!', 'Service updated!')
                          : l10n.tr('تم نشر الخدمة بنجاح!', 'Service published!')),
                    ),
                  );
                } else {
                  messenger.showSnackBar(SnackBar(content: Text(mp.errorMessage ?? 'Error')));
                }
              },
              child: Text(existing != null ? l10n.tr('حفظ التعديلات', 'Save Changes') : l10n.tr('نشر الخدمة', 'Publish')),
            ),
          ],
        ),
      ),
    );
  }

  void _showAddPortfolioDialog(LocaleProvider l10n) {
    final titleCtrl = TextEditingController();
    final descCtrl = TextEditingController();
    final dateCtrl = TextEditingController(text: '2026-12');
    int? mediaFileId;
    String? pickedFileName;
    bool uploading = false;

    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlgState) => AlertDialog(
          title: Text(l10n.tr('إضافة عمل لمعرض الأعمال', 'Add Portfolio Item')),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(controller: titleCtrl, decoration: InputDecoration(labelText: l10n.tr('عنوان المشروع', 'Project Title'))),
                const SizedBox(height: 8),
                TextField(
                  controller: descCtrl,
                  maxLines: 3,
                  decoration: InputDecoration(labelText: l10n.tr('تفاصيل العمل المنجز', 'Work Description')),
                ),
                const SizedBox(height: 8),
                TextField(controller: dateCtrl, decoration: InputDecoration(labelText: l10n.tr('التاريخ (مثلاً 2026-12)', 'Label'))),
                const SizedBox(height: 10),
                OutlinedButton.icon(
                  onPressed: uploading
                      ? null
                      : () async {
                          final mp = context.read<MarketplaceProvider>();
                          final picked = await pickSecureUploadFile();
                          if (picked == null || !ctx.mounted) return;
                          setDlgState(() => uploading = true);
                          final id = await mp.uploadSecureMedia(
                            purpose: 'portfolio',
                            originalName: picked.name,
                            base64Data: picked.base64Data,
                          );
                          if (!ctx.mounted) return;
                          setDlgState(() {
                            uploading = false;
                            if (id != null) {
                              mediaFileId = id;
                              pickedFileName = picked.name;
                            }
                          });
                        },
                  icon: uploading
                      ? const SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2))
                      : const Icon(Icons.add_photo_alternate_outlined),
                  label: Text(
                    pickedFileName != null
                        ? '${l10n.tr('تم إرفاق:', 'Attached:')} $pickedFileName'
                        : l10n.tr('إرفاق صورة للعمل (اختياري)', 'Attach Project Photo (Optional)'),
                  ),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: Text(l10n.tr('إلغاء', 'Cancel'))),
            FilledButton(
              onPressed: uploading
                  ? null
                  : () async {
                      if (titleCtrl.text.trim().length < 3 || descCtrl.text.trim().length < 5) return;
                      final ok = await context.read<MarketplaceProvider>().createPortfolioItem(
                            title: titleCtrl.text.trim(),
                            description: descCtrl.text.trim(),
                            completedLabel: dateCtrl.text.trim(),
                            mediaFileId: mediaFileId,
                          );
                      if (!ctx.mounted) return;
                      Navigator.pop(ctx);
                      if (ok) await _loadAll();
                    },
              child: Text(l10n.tr('حفظ', 'Save')),
            ),
          ],
        ),
      ),
    );
  }

  void _showProposeCategoryDialog(LocaleProvider l10n) {
    final arCtrl = TextEditingController();
    final enCtrl = TextEditingController();
    final descCtrl = TextEditingController();
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(l10n.tr('اقتراح قسم / تخصص جديد', 'Propose New Department')),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(controller: arCtrl, decoration: InputDecoration(labelText: l10n.tr('اسم القسم بالعربية', 'Arabic Name'))),
            const SizedBox(height: 8),
            TextField(controller: enCtrl, decoration: InputDecoration(labelText: l10n.tr('الاسم بالإنجليزية (اختياري)', 'English Name'))),
            const SizedBox(height: 8),
            TextField(controller: descCtrl, maxLines: 2, decoration: InputDecoration(labelText: l10n.tr('وصف التخصص', 'Description'))),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: Text(l10n.tr('إلغاء', 'Cancel'))),
          FilledButton(
            onPressed: () async {
              if (arCtrl.text.trim().length < 2) return;
              final messenger = ScaffoldMessenger.of(context);
              final ok = await context.read<MarketplaceProvider>().proposeCategory(
                    nameAr: arCtrl.text.trim(),
                    nameEn: enCtrl.text.trim(),
                    description: descCtrl.text.trim(),
                  );
              if (!ctx.mounted) return;
              Navigator.pop(ctx);
              messenger.showSnackBar(
                SnackBar(content: Text(ok ? l10n.tr('تم إرسال مقترح القسم لموافقة الإدارة.', 'Proposal submitted!') : 'Error')),
              );
            },
            child: Text(l10n.tr('إرسال للمراجعة', 'Submit')),
          ),
        ],
      ),
    );
  }

  void _showCheckoutDialog({
    required String title,
    required String purpose,
    int? planId,
    required double baseYer,
    required double baseUsd,
    required double baseSar,
    required LocaleProvider l10n,
  }) {
    final mp = context.read<MarketplaceProvider>();
    String currency = 'YER';
    String method = 'manual_transfer';
    final couponCtrl = TextEditingController();
    final refCtrl = TextEditingController();
    Map<String, dynamic>? discountPreview;
    int? receiptMediaId;
    String receiptFileName = '';
    bool uploadingReceipt = false;

    double amountForCurrency(String c) {
      if (c == 'USD') return baseUsd;
      if (c == 'SAR') return baseSar;
      return baseYer;
    }

    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlgState) {
          final baseAmt = amountForCurrency(currency);
          final finalAmt = discountPreview != null ? (discountPreview!['finalAmount'] as num).toDouble() : baseAmt;
          return AlertDialog(
            title: Text(title),
            content: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  DropdownButtonFormField<String>(
                    initialValue: currency,
                    decoration: InputDecoration(labelText: l10n.tr('عملة الدفع', 'Currency')),
                    items: const [
                      DropdownMenuItem(value: 'YER', child: Text('الريال اليمني (YER)')),
                      DropdownMenuItem(value: 'USD', child: Text('دولار أمريكي (USD)')),
                      DropdownMenuItem(value: 'SAR', child: Text('ريال سعودي (SAR)')),
                    ],
                    onChanged: (v) {
                      if (v != null) setDlgState(() { currency = v; discountPreview = null; });
                    },
                  ),
                  const SizedBox(height: 8),
                  DropdownButtonFormField<String>(
                    initialValue: method,
                    decoration: InputDecoration(labelText: l10n.tr('وسيلة الدفع', 'Payment Method')),
                    items: const [
                      DropdownMenuItem(value: 'manual_transfer', child: Text('حوالة بنكية / الكريمي (إيصال)')),
                      DropdownMenuItem(value: 'onecash_api', child: Text('محفظة ون كاش (OneCash)')),
                      DropdownMenuItem(value: 'jawali_api', child: Text('محفظة جوالي (Jawali)')),
                    ],
                    onChanged: (v) {
                      if (v != null) setDlgState(() => method = v);
                    },
                  ),
                  if (mp.platformPolicy.localPaymentAccounts.isNotEmpty) ...[
                    const SizedBox(height: 8),
                    Container(
                      padding: const EdgeInsets.all(8),
                      decoration: BoxDecoration(
                        color: AppTheme.darbGold.withValues(alpha: 0.12),
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: mp.platformPolicy.localPaymentAccounts
                            .map((acc) => Text('${acc['labelAr']}: ${acc['accountNo']}', style: const TextStyle(fontSize: 11)))
                            .toList(),
                      ),
                    ),
                  ],
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: couponCtrl,
                          decoration: InputDecoration(labelText: l10n.tr('كوبون خصم (مثل DARB50)', 'Coupon Code')),
                        ),
                      ),
                      const SizedBox(width: 6),
                      TextButton(
                        onPressed: () async {
                          final preview = await mp.validateCoupon(
                            code: couponCtrl.text.trim(),
                            amount: baseAmt,
                            currency: currency,
                            purpose: purpose,
                          );
                          setDlgState(() => discountPreview = preview);
                        },
                        child: Text(l10n.tr('تطبيق', 'Apply')),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text(
                    '${l10n.tr('المبلغ المطلوب:', 'Total Due:')} $finalAmt $currency',
                    style: const TextStyle(fontWeight: FontWeight.w800, color: AppTheme.yemeniGreen),
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: refCtrl,
                    decoration: InputDecoration(labelText: l10n.tr('رقم الحوالة / المرجع', 'Payment Reference')),
                  ),
                  const SizedBox(height: 8),
                  OutlinedButton.icon(
                    onPressed: uploadingReceipt
                        ? null
                        : () async {
                            final picked = await pickSecureUploadFile();
                            if (picked == null) return;
                            setDlgState(() => uploadingReceipt = true);
                            final mediaId = await mp.uploadSecureMedia(
                              purpose: 'receipt',
                              originalName: picked.name,
                              base64Data: picked.base64Data,
                            );
                            if (!ctx.mounted) return;
                            setDlgState(() {
                              uploadingReceipt = false;
                              if (mediaId != null) {
                                receiptMediaId = mediaId;
                                receiptFileName = picked.name;
                              }
                            });
                          },
                    icon: uploadingReceipt
                        ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2))
                        : const Icon(Icons.receipt_long_outlined),
                    label: Text(
                      receiptFileName.isNotEmpty
                          ? l10n.tr('تم إرفاق الإيصال: $receiptFileName', 'Attached: $receiptFileName')
                          : l10n.tr('إرفاق صورة الإيصال (اختياري)', 'Attach Receipt Image (Optional)'),
                    ),
                  ),
                ],
              ),
            ),
            actions: [
              TextButton(onPressed: () => Navigator.pop(ctx), child: Text(l10n.tr('إلغاء', 'Cancel'))),
              FilledButton(
                onPressed: uploadingReceipt
                    ? null
                    : () async {
                        final messenger = ScaffoldMessenger.of(context);
                        bool ok = false;
                        if (purpose == 'blue_badge') {
                          ok = await mp.requestBlueBadge(
                            currency: currency,
                            paymentMethod: method,
                            paymentRef: refCtrl.text.trim(),
                            couponCode: couponCtrl.text.trim(),
                            receiptMediaId: receiptMediaId,
                          );
                        } else if (planId != null) {
                          ok = await mp.subscribeToPlan(
                            planId,
                            currency: currency,
                            paymentMethod: method,
                            paymentRef: refCtrl.text.trim(),
                            couponCode: couponCtrl.text.trim(),
                            receiptMediaId: receiptMediaId,
                          );
                        }
                        if (!ctx.mounted) return;
                        Navigator.pop(ctx);
                        messenger.showSnackBar(
                          SnackBar(
                            content: Text(ok
                                ? l10n.tr('تم إرسال الطلب المالي للمراجعة المالية!', 'Submitted for review!')
                                : (mp.errorMessage ?? 'Error')),
                          ),
                        );
                      },
                child: Text(l10n.tr('تأكيد وإرسال', 'Submit')),
              ),
            ],
          );
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final user = context.watch<AuthProvider>().user;
    final mp = context.watch<MarketplaceProvider>();
    final l10n = context.watch<LocaleProvider>();
    final policy = mp.platformPolicy;
    final myServices = mp.services.where((s) => s.providerId == user?.id).toList();
    final sub = mp.mySubscription?['subscription'] as Map<String, dynamic>?;
    final usage = mp.mySubscription?['usage'] as Map<String, dynamic>?;
    final isPaidSub = sub != null && sub['code'] != 'free';
    final isPhase3 = policy.monetizationPhase == 'PROVIDER_SUBSCRIPTION';

    return Scaffold(
      body: RefreshIndicator(
        onRefresh: _loadAll,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(14, 14, 14, 88),
          children: [
            // Phase & KYC Status Banner
            DarbCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Icon(
                        user?.kycStatus == 'approved' ? Icons.verified_user : Icons.hourglass_top,
                        color: user?.kycStatus == 'approved' ? AppTheme.yemeniGreen : AppTheme.darbGold,
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          user?.kycStatus == 'approved'
                              ? l10n.tr('حساب مقدم خدمة معتمد ومفعّل', 'Approved Provider Account')
                              : l10n.tr('بانتظار موافقة الإدارة على بيانات الانضمام (${user?.kycStatus})',
                                  'Pending Admin Onboarding Review (${user?.kycStatus})'),
                          style: const TextStyle(fontWeight: FontWeight.w800),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text(
                    policy.monetizationPhase == 'LAUNCH_FREE'
                        ? l10n.tr('المرحلة 1 (الانطلاقة المجانية): جميع الخدمات والعروض مجانية حالياً للمزودين المعتمدين.',
                            'Phase 1 (Launch Free): All provider services & offers are free.')
                        : policy.monetizationPhase == 'BADGE_MONETIZATION'
                            ? l10n.tr('المرحلة 2: التقديم مجاني، وتستطيع طلب الشارة الزرقاء الموثّقة لتعزيز ثقة العملاء.',
                                'Phase 2: Core work is free; Blue Verification Badge is available.')
                            : isPaidSub
                                ? l10n.tr('المرحلة 3: اشتراكك نشط وتتمتع بكامل صلاحيات التقديم وتلقي العمل.',
                                    'Phase 3: Active paid subscription.')
                                : l10n.tr('المرحلة 3 (وضع التصفح فقط): فعّل باقة اشتراك للتمكن من تقديم العروض أو أخذ عمل جديد.',
                                    'Phase 3 (Browse-Only): Activate a subscription to take new work.'),
                    style: const TextStyle(fontSize: 12),
                  ),
                ],
              ),
            ),

            // Blue Verification Badge Card (Phase 2 & 3)
            if (policy.monetizationPhase != 'LAUNCH_FREE')
              DarbCard(
                child: Row(
                  children: [
                    const Icon(Icons.verified, color: Colors.blue, size: 30),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            user?.hasBlueBadge == true
                                ? l10n.tr('الشارة الزرقاء مفعلة في حسابك', 'Blue Badge Active')
                                : l10n.tr('توثيق الشارة الزرقاء (${policy.blueBadgeFeeYer.toInt()} YER)',
                                    'Blue Verification Badge (\$${policy.blueBadgeFeeUsd})'),
                            style: const TextStyle(fontWeight: FontWeight.w700),
                          ),
                          Text(
                            l10n.tr('علامة ثقة عالية وأولوية في ظهور ملفك الشخصي وخدماتك.',
                                'Proves verified identity, quality & gives priority ranking.'),
                            style: const TextStyle(fontSize: 11),
                          ),
                        ],
                      ),
                    ),
                    if (user?.hasBlueBadge != true && user?.blueBadgeStatus != 'pending')
                      FilledButton(
                        onPressed: () => _showCheckoutDialog(
                          title: l10n.tr('طلب الشارة الزرقاء', 'Request Blue Badge'),
                          purpose: 'blue_badge',
                          baseYer: policy.blueBadgeFeeYer,
                          baseUsd: policy.blueBadgeFeeUsd,
                          baseSar: policy.blueBadgeFeeSar,
                          l10n: l10n,
                        ),
                        child: Text(l10n.tr('تقديم', 'Apply')),
                      )
                    else if (user?.blueBadgeStatus == 'pending')
                      const DarbStatusChip(label: 'قيد المراجعة', color: AppTheme.darbGold),
                  ],
                ),
              ),

            // Subscription Plans Card
            Card(
              color: Theme.of(context).colorScheme.primary.withValues(alpha: 0.08),
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Icon(Icons.workspace_premium, color: Theme.of(context).colorScheme.primary),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            sub != null
                                ? '${l10n.tr('باقتك:', 'Current Plan:')} ${l10n.isArabic ? sub['nameAr'] : sub['nameEn']}'
                                : l10n.tr('لا يوجد اشتراك نشط', 'No Active Subscription'),
                            style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
                          ),
                        ),
                        if (isPhase3 && !isPaidSub)
                          const DarbStatusChip(label: 'تصفح فقط', color: Colors.orange),
                      ],
                    ),
                    if (policy.monetizationPhase == 'LAUNCH_FREE') ...[
                      const SizedBox(height: 6),
                      Text(
                        l10n.tr(
                          'في المرحلة الأولى الحالية جميع المزايا الأساسية مجانية بدون رسوم. يمكنك استعراض باقات المرحلة الثالثة والشارة الزرقاء هنا:',
                          'Phase 1 is completely free for approved providers. Future plans & limits:',
                        ),
                        style: const TextStyle(fontSize: 12),
                      ),
                    ] else if (sub != null && usage != null) ...[
                      const SizedBox(height: 6),
                      Text(
                        '${l10n.tr('الخدمات:', 'Services:')} ${usage['servicesUsed']}/${sub['maxServices']}  •  '
                        '${l10n.tr('العروض:', 'Offers:')} ${usage['offersUsed']}/${sub['maxOffersPerMonth']}',
                        style: const TextStyle(fontSize: 12),
                      ),
                    ],
                    const SizedBox(height: 10),
                    Wrap(
                      spacing: 8,
                      runSpacing: 6,
                      children: mp.plans.map((p) {
                        final labelYer = p.priceYer > 0
                            ? '${p.priceYer.toInt()} YER / \$${p.priceMonthly.toInt()}'
                            : l10n.tr('مجاني', 'Free');
                        return ActionChip(
                          label: Text('${l10n.isArabic ? p.nameAr : p.nameEn} ($labelYer)'),
                          onPressed: () {
                            if (policy.monetizationPhase == 'LAUNCH_FREE' && p.priceYer > 0) {
                              ScaffoldMessenger.of(context).showSnackBar(
                                SnackBar(
                                  content: Text(l10n.tr(
                                    'المنصة حالياً في المرحلة الأولى المجانية — لا يلزم الدفع الآن.',
                                    'Platform is currently in Phase 1 (Free) — no payment needed yet.',
                                  )),
                                ),
                              );
                              return;
                            }
                            _showCheckoutDialog(
                              title: '${l10n.tr('تفعيل باقة:', 'Checkout:')} ${p.nameAr}',
                              purpose: 'subscription',
                              planId: p.id,
                              baseYer: p.priceYer,
                              baseUsd: p.priceMonthly,
                              baseSar: p.priceSar > 0 ? p.priceSar : p.priceMonthly * 4,
                              l10n: l10n,
                            );
                          },
                        );
                      }).toList(),
                    ),
                  ],
                ),
              ),
            ),

            // Referral Code + Category Proposal Quick Row
            if (user != null)
              DarbCard(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        const Icon(Icons.card_giftcard, color: AppTheme.darbGold),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            '${l10n.tr('كود دعوتك:', 'Referral Code:')} ${user.referralCode}',
                            style: const TextStyle(fontWeight: FontWeight.w700),
                          ),
                        ),
                        IconButton(
                          icon: const Icon(Icons.copy, size: 18),
                          onPressed: () {
                            Clipboard.setData(ClipboardData(text: user.referralCode));
                            ScaffoldMessenger.of(context).showSnackBar(
                              SnackBar(content: Text(l10n.tr('تم نسخ كود الإحالة!', 'Referral code copied!'))),
                            );
                          },
                        ),
                      ],
                    ),
                    Wrap(
                      spacing: 8,
                      children: [
                        OutlinedButton.icon(
                          onPressed: () => _showProposeCategoryDialog(l10n),
                          icon: const Icon(Icons.category_outlined, size: 16),
                          label: Text(l10n.tr('اقتراح قسم جديد', 'Propose Category')),
                        ),
                        OutlinedButton.icon(
                          onPressed: () => _showAddPortfolioDialog(l10n),
                          icon: const Icon(Icons.collections_bookmark_outlined, size: 16),
                          label: Text(l10n.tr('إضافة لمعرض الأعمال', 'Add Portfolio')),
                        ),
                      ],
                    ),
                  ],
                ),
              ),

            if (mp.myCategoryProposals.isNotEmpty) ...[
              const SizedBox(height: 8),
              Text(l10n.tr('مقترحات الأقسام المرسلة', 'Submitted Category Proposals'),
                  style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
              const SizedBox(height: 6),
              ...mp.myCategoryProposals.map((cp) => Card(
                    margin: const EdgeInsets.only(bottom: 6),
                    child: ListTile(
                      dense: true,
                      title: Text('${cp['nameAr'] ?? ''}'),
                      subtitle: Text('${cp['description'] ?? ''}'),
                      trailing: DarbStatusChip(
                        label: '${cp['status'] ?? 'pending'}',
                        color: cp['status'] == 'approved'
                            ? AppTheme.yemeniGreen
                            : (cp['status'] == 'rejected' ? Colors.red : AppTheme.darbGold),
                      ),
                    ),
                  )),
            ],

            if (mp.myPayments.isNotEmpty) ...[
              const SizedBox(height: 8),
              Text(l10n.tr('طلبات الدفع والتوثيق', 'Submitted Payments & Badge Requests'),
                  style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
              const SizedBox(height: 6),
              ...mp.myPayments.map((pay) => Card(
                    margin: const EdgeInsets.only(bottom: 6),
                    child: ListTile(
                      dense: true,
                      title: Text('${pay['purpose']} • ${pay['finalAmount'] ?? pay['amount'] ?? 0} ${pay['currency']}'),
                      subtitle: Text('${pay['paymentMethod']} ${pay['paymentRef'] ?? ''}'),
                      trailing: DarbStatusChip(
                        label: '${pay['status'] ?? 'pending'}',
                        color: pay['status'] == 'approved'
                            ? AppTheme.yemeniGreen
                            : (pay['status'] == 'rejected' ? Colors.red : AppTheme.darbGold),
                      ),
                    ),
                  )),
            ],

            const SizedBox(height: 8),
            Text('${l10n.tr('معرض أعمالي', 'My Portfolio')} (${_portfolio.length})',
                style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
            const SizedBox(height: 6),
            ..._portfolio.map((p) => Card(
                  margin: const EdgeInsets.only(bottom: 8),
                  child: ListTile(
                    leading: p.mediaFileId != null
                        ? DarbProtectedImage(mediaId: p.mediaFileId!, width: 52, height: 52, borderRadius: 8)
                        : const Icon(Icons.work_history_outlined),
                    title: Text(p.title, style: const TextStyle(fontWeight: FontWeight.w700)),
                    subtitle: Text('${p.completedLabel} • ${p.description}', maxLines: 2, overflow: TextOverflow.ellipsis),
                    trailing: IconButton(
                      icon: const Icon(Icons.delete_outline, color: Colors.red),
                      onPressed: () async {
                        await mp.deletePortfolioItem(p.id);
                        await _loadAll();
                      },
                    ),
                  ),
                )),

            const SizedBox(height: 8),
            Text(l10n.tr('خدماتي المنشورة', 'My Published Services'),
                style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
            const SizedBox(height: 8),
            if (myServices.isEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 24),
                child: Center(child: Text(l10n.tr('لا توجد خدمات منشورة بعد.', 'No services published yet.'))),
              )
            else
              ...myServices.map((s) {
                final locPart = s.deliveryMode == 'remote'
                    ? l10n.tr('عن بُعد', 'Remote')
                    : (s.city.isNotEmpty ? s.city : l10n.tr('حضوري', 'On-site'));
                return Card(
                  margin: const EdgeInsets.only(bottom: 10),
                  child: ListTile(
                    title: Text(s.title, style: const TextStyle(fontWeight: FontWeight.bold)),
                    subtitle: Text('${s.categoryName} • $locPart • ${s.price.toInt()} ${s.currency}'),
                    trailing: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        IconButton(
                          tooltip: l10n.tr('تعديل', 'Edit'),
                          icon: const Icon(Icons.edit_outlined),
                          onPressed: () => _showAddServiceDialog(l10n, existing: s),
                        ),
                        IconButton(
                          tooltip: l10n.tr('حذف', 'Delete'),
                          icon: const Icon(Icons.delete_outline, color: Colors.red),
                          onPressed: () => mp.deleteService(s.id),
                        ),
                      ],
                    ),
                  ),
                );
              }),
          ],
        ),
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => _showAddServiceDialog(l10n),
        icon: const Icon(Icons.add),
        label: Text(l10n.tr('إضافة خدمة', 'Add Service')),
      ),
    );
  }
}

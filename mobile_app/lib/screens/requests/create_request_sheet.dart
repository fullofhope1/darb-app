import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../core/l10n/app_strings.dart';
import '../../core/models/models.dart';
import '../../core/providers/marketplace_provider.dart';
import '../../core/security/input_validator.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/location_picker.dart';

Future<void> showCreateRequestSheet(
  BuildContext context, {
  int? initialCategoryId,
  ServiceModel? targetService,
}) async {
  final mp = context.read<MarketplaceProvider>();
  final l10n = context.read<LocaleProvider>();
  if (mp.categories.isEmpty) await mp.loadCategories();
  if (mp.governorates.isEmpty) await mp.loadLocations();
  if (!context.mounted || mp.categories.isEmpty) return;

  final formKey = GlobalKey<FormState>();
  int categoryId = initialCategoryId ?? targetService?.categoryId ?? mp.categories.first.id;
  String governorate = targetService?.governorate.isNotEmpty == true ? targetService!.governorate : 'صنعاء';
  String district = targetService?.district.isNotEmpty == true ? targetService!.district : 'السبعين';
  String city = targetService?.city.isNotEmpty == true ? targetService!.city : 'صنعاء';
  String pricingType = targetService?.pricingType ?? 'negotiable';
  String currency = targetService?.currency ?? 'YER';
  String deliveryMode = targetService?.deliveryMode == 'remote' ? 'remote' : 'onsite';
  String bookingSlot = 'مرن';

  final now = DateTime.now().add(const Duration(days: 1));
  final defaultDate =
      '${now.year}-${now.month.toString().padLeft(2, '0')}-${now.day.toString().padLeft(2, '0')}';

  final titleCtrl = TextEditingController(
    text: targetService != null ? 'طلب: ${targetService.title}' : '',
  );
  final detailsCtrl = TextEditingController();
  final addressCtrl = TextEditingController();
  final dateCtrl = TextEditingController(text: defaultDate);
  final budgetCtrl = TextEditingController(
    text: targetService != null && targetService.price > 0 ? targetService.price.toInt().toString() : '',
  );

  final slots = [
    ('مرن', l10n.tr('مرن حسب الاتفاق', 'Flexible')),
    ('09:00-12:00', l10n.tr('صباحاً (9-12)', 'Morning (9-12)')),
    ('12:00-16:00', l10n.tr('ظهراً (12-4)', 'Afternoon (12-4)')),
    ('16:00-20:00', l10n.tr('مساءً (4-8)', 'Evening (4-8)')),
  ];

  bool isSubmitting = false;
  String? sheetError;

  await showModalBottomSheet(
    context: context,
    isScrollControlled: true,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setSheetState) {
        final isRemote = deliveryMode == 'remote';
        return Padding(
          padding: EdgeInsets.only(
            left: 20,
            right: 20,
            top: 20,
            bottom: MediaQuery.of(ctx).viewInsets.bottom + 20,
          ),
          child: Form(
            key: formKey,
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    targetService != null
                        ? l10n.tr('حجز خدمة وطلب تنفيذ', 'Book Service & Confirm Slot')
                        : l10n.tr('اطلب خدمة — يصل فوراً لجميع المتخصصين بالقسم', 'Request Service — Broadcast to Specialists'),
                    style: TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.w800,
                      color: Theme.of(ctx).colorScheme.primary,
                    ),
                  ),
                  const SizedBox(height: 12),
                  DropdownButtonFormField<int>(
                    initialValue: categoryId,
                    decoration: InputDecoration(labelText: l10n.tr('القسم / التخصص', 'Department')),
                    items: mp.categories
                        .map((c) => DropdownMenuItem(value: c.id, child: Text(c.localizedName(l10n.isArabic))))
                        .toList(),
                    onChanged: (v) {
                      if (v != null) setSheetState(() => categoryId = v);
                    },
                  ),
                  const SizedBox(height: 10),
                  SegmentedButton<String>(
                    segments: [
                      ButtonSegment(value: 'onsite', label: Text(l10n.tr('حضوري / ميداني', 'On-site')), icon: const Icon(Icons.home_repair_service_outlined)),
                      ButtonSegment(value: 'remote', label: Text(l10n.tr('عن بُعد (أونلاين)', 'Remote')), icon: const Icon(Icons.public_outlined)),
                    ],
                    selected: {deliveryMode},
                    onSelectionChanged: (v) => setSheetState(() {
                      deliveryMode = v.first;
                      sheetError = null;
                    }),
                  ),
                  const SizedBox(height: 10),
                  TextFormField(
                    controller: titleCtrl,
                    validator: (v) {
                      final reqErr = InputValidator.validateRequired(v, l10n.tr('عنوان الطلب', 'Title'));
                      if (reqErr != null) return reqErr;
                      if (v!.trim().length < 3) {
                        return l10n.tr('اكتب عنواناً من 3 أحرف على الأقل', 'Title must be at least 3 chars');
                      }
                      return null;
                    },
                    decoration: InputDecoration(labelText: l10n.tr('ماذا تحتاج باختصار؟', 'What do you need?')),
                  ),
                  const SizedBox(height: 10),
                  TextFormField(
                    controller: detailsCtrl,
                    maxLines: 3,
                    validator: (v) {
                      final reqErr = InputValidator.validateRequired(v, l10n.tr('التفاصيل', 'Details'));
                      if (reqErr != null) return reqErr;
                      if (v!.trim().length < 3) {
                        return l10n.tr('اشرح المطلوب في 3 أحرف على الأقل', 'Details must be at least 3 chars');
                      }
                      return null;
                    },
                    decoration: InputDecoration(labelText: l10n.tr('اشرح التفاصيل المطلوبة', 'Describe details')),
                  ),
                  const SizedBox(height: 10),
                  if (isRemote)
                    Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: AppTheme.yemeniGreen.withValues(alpha: 0.08),
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(color: AppTheme.yemeniGreen.withValues(alpha: 0.25)),
                      ),
                      child: Row(
                        children: [
                          const Icon(Icons.public, color: AppTheme.yemeniGreen, size: 20),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              l10n.tr(
                                'طلب عن بُعد (أونلاين): لا يلزم تحديد محافظة أو عنوان ميداني — يصل لجميع المتخصصين المتاحين.',
                                'Remote (Online) request: No governorate or street address required.',
                              ),
                              style: const TextStyle(fontSize: 12),
                            ),
                          ),
                        ],
                      ),
                    )
                  else ...[
                    DarbLocationPicker(
                      governorate: governorate,
                      district: district,
                      onChanged: (sel) => setSheetState(() {
                        governorate = sel.governorate;
                        district = sel.district;
                        city = sel.city;
                      }),
                    ),
                    const SizedBox(height: 10),
                    TextFormField(
                      controller: addressCtrl,
                      validator: (v) {
                        if (isRemote) return null;
                        final reqErr = InputValidator.validateRequired(v, l10n.tr('العنوان', 'Address'));
                        if (reqErr != null) return reqErr;
                        if (v!.trim().length < 2) {
                          return l10n.tr('أدخل الحي أو العنوان الدقيق', 'Address is too short');
                        }
                        return null;
                      },
                      decoration: InputDecoration(
                        labelText: l10n.tr('الحي / العنوان الدقيق (يُخفى حتى قبول العرض)', 'Street / Address (hidden until acceptance)'),
                      ),
                    ),
                  ],
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        flex: 3,
                        child: DropdownButtonFormField<String>(
                          isExpanded: true,
                          initialValue: pricingType,
                          decoration: InputDecoration(labelText: l10n.tr('نوع التسعير', 'Pricing')),
                          items: [
                            DropdownMenuItem(value: 'negotiable', child: Text(l10n.tr('تفاوض وعروض', 'Negotiable'), overflow: TextOverflow.ellipsis)),
                            DropdownMenuItem(value: 'fixed', child: Text(l10n.tr('سعر محدد', 'Fixed'), overflow: TextOverflow.ellipsis)),
                            DropdownMenuItem(value: 'inspection', child: Text(l10n.tr('بعد المعاينة', 'Inspection'), overflow: TextOverflow.ellipsis)),
                          ],
                          onChanged: (v) {
                            if (v != null) setSheetState(() => pricingType = v);
                          },
                        ),
                      ),
                      const SizedBox(width: 6),
                      SizedBox(
                        width: 84,
                        child: DropdownButtonFormField<String>(
                          isExpanded: true,
                          initialValue: currency,
                          decoration: InputDecoration(labelText: l10n.tr('العملة', 'Currency')),
                          items: const [
                            DropdownMenuItem(value: 'YER', child: Text('YER')),
                            DropdownMenuItem(value: 'SAR', child: Text('SAR')),
                            DropdownMenuItem(value: 'USD', child: Text('USD')),
                          ],
                          onChanged: (v) {
                            if (v != null) setSheetState(() => currency = v);
                          },
                        ),
                      ),
                      const SizedBox(width: 6),
                      Expanded(
                        flex: 2,
                        child: TextFormField(
                          controller: budgetCtrl,
                          keyboardType: TextInputType.number,
                          validator: (v) {
                            if (pricingType == 'fixed') {
                              final numVal = double.tryParse((v ?? '').trim()) ?? 0;
                              if (numVal <= 0) {
                                return l10n.tr('أدخل السعر الثابت', 'Enter fixed price');
                              }
                            }
                            return null;
                          },
                          decoration: InputDecoration(labelText: l10n.tr('الميزانية', 'Budget')),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  TextFormField(
                    controller: dateCtrl,
                    readOnly: true,
                    onTap: () async {
                      final picked = await showDatePicker(
                        context: ctx,
                        initialDate: now,
                        firstDate: DateTime.now(),
                        lastDate: DateTime.now().add(const Duration(days: 180)),
                      );
                      if (picked != null) {
                        dateCtrl.text =
                            '${picked.year}-${picked.month.toString().padLeft(2, '0')}-${picked.day.toString().padLeft(2, '0')}';
                      }
                    },
                    decoration: InputDecoration(
                      labelText: l10n.tr('تاريخ التنفيذ المفضل', 'Preferred Date'),
                      suffixIcon: const Icon(Icons.calendar_today_outlined),
                    ),
                  ),
                  const SizedBox(height: 10),
                  Text(
                    l10n.tr('الفترة الزمنية المناسبة (Booking Slot):', 'Preferred Time Slot:'),
                    style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
                  ),
                  const SizedBox(height: 6),
                  Wrap(
                    spacing: 6,
                    runSpacing: 4,
                    children: slots
                        .map((slot) => ChoiceChip(
                              label: Text(slot.$2, style: const TextStyle(fontSize: 12)),
                              selected: bookingSlot == slot.$1,
                              onSelected: (_) => setSheetState(() => bookingSlot = slot.$1),
                            ))
                        .toList(),
                  ),
                  const SizedBox(height: 10),
                  Container(
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: AppTheme.darbGold.withValues(alpha: 0.12),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Text(
                      l10n.tr(
                        'الدفع والاتفاق يتم مباشرة بينك وبين مقدم الخدمة بعد المعاينة أو الإنجاز — بدون احتجاز أموال أو عمولة وساطة من التطبيق.',
                        'Direct agreement & payment with provider upon inspection or delivery — zero escrow or hidden hold.',
                      ),
                      style: const TextStyle(fontSize: 11),
                    ),
                  ),
                  if (sheetError != null) ...[
                    const SizedBox(height: 10),
                    Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: AppTheme.errorColor.withValues(alpha: 0.1),
                        borderRadius: BorderRadius.circular(8),
                        border: Border.all(color: AppTheme.errorColor.withValues(alpha: 0.4)),
                      ),
                      child: Text(
                        sheetError!,
                        style: const TextStyle(color: AppTheme.errorColor, fontSize: 12, fontWeight: FontWeight.w600),
                      ),
                    ),
                  ],
                  const SizedBox(height: 14),
                  SizedBox(
                    height: 52,
                    child: FilledButton.icon(
                      onPressed: isSubmitting
                          ? null
                          : () async {
                              if (!formKey.currentState!.validate()) return;
                              setSheetState(() {
                                isSubmitting = true;
                                sheetError = null;
                              });
                              final messenger = ScaffoldMessenger.of(context);
                              final notifiedCount = await mp.createBroadcastRequest(
                                categoryId: categoryId,
                                serviceId: targetService?.id,
                                title: titleCtrl.text.trim(),
                                details: detailsCtrl.text.trim(),
                                address: isRemote ? 'عن بُعد (أونلاين)' : addressCtrl.text.trim(),
                                governorate: isRemote ? 'عن بُعد' : governorate,
                                district: isRemote ? 'أونلاين' : district,
                                city: isRemote ? 'عن بُعد' : city,
                                preferredDate: dateCtrl.text.trim(),
                                bookingSlot: bookingSlot,
                                pricingType: pricingType,
                                currency: currency,
                                deliveryMode: deliveryMode,
                                budget: double.tryParse(budgetCtrl.text.trim()) ?? 0,
                              );
                              if (!ctx.mounted) return;
                              if (notifiedCount != null) {
                                Navigator.pop(ctx);
                                messenger.showSnackBar(
                                  SnackBar(
                                    content: Text(
                                      l10n.tr(
                                        'تم إرسال طلبك بنجاح إلى $notifiedCount متخصص في نفس القسم!',
                                        'Request broadcast to $notifiedCount specialists!',
                                      ),
                                    ),
                                  ),
                                );
                              } else {
                                setSheetState(() {
                                  isSubmitting = false;
                                  sheetError = mp.errorMessage ?? l10n.tr('تعذر إرسال الطلب، تحقق من البيانات.', 'Failed to submit request.');
                                });
                              }
                            },
                      icon: isSubmitting
                          ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                          : const Icon(Icons.campaign_outlined),
                      label: Text(l10n.tr('إرسال وبث الطلب للمتخصصين', 'Broadcast Request')),
                    ),
                  ),
                ],
              ),
            ),
          ),
        );
      },
    ),
  );
}

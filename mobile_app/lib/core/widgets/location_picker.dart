import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../l10n/app_strings.dart';
import '../models/models.dart';
import '../providers/marketplace_provider.dart';
import '../theme/app_theme.dart';

class DarbLocationSelection {
  final String governorate;
  final String district;
  final String city;

  const DarbLocationSelection({
    required this.governorate,
    required this.district,
    required this.city,
  });
}

class DarbLocationPicker extends StatefulWidget {
  final String governorate;
  final String district;
  final ValueChanged<DarbLocationSelection> onChanged;
  final bool showGpsButton;
  final bool includeAllOption;

  const DarbLocationPicker({
    super.key,
    required this.governorate,
    required this.district,
    required this.onChanged,
    this.showGpsButton = true,
    this.includeAllOption = false,
  });

  @override
  State<DarbLocationPicker> createState() => _DarbLocationPickerState();
}

class _DarbLocationPickerState extends State<DarbLocationPicker> {
  static final List<GovernorateModel> _fallbackGovernorates = [
    GovernorateModel(nameAr: 'صنعاء', nameEn: 'Sanaa', city: 'صنعاء', districts: ['السبعين', 'التحرير', 'حدة', 'شعوب']),
    GovernorateModel(nameAr: 'عدن', nameEn: 'Aden', city: 'عدن', districts: ['خور مكسر', 'المنصورة', 'كريتر']),
    GovernorateModel(nameAr: 'تعز', nameEn: 'Taiz', city: 'تعز', districts: ['القاهرة', 'المظفر', 'صالة']),
    GovernorateModel(nameAr: 'الحديدة', nameEn: 'Hudaydah', city: 'الحديدة', districts: ['الحوك', 'الحالي', 'الميناء']),
    GovernorateModel(nameAr: 'إب', nameEn: 'Ibb', city: 'إب', districts: ['الظهار', 'المشنة']),
    GovernorateModel(nameAr: 'حضرموت', nameEn: 'Hadhramaut', city: 'المكلا', districts: ['المكلا', 'سيئون']),
    GovernorateModel(nameAr: 'عن بُعد / عالمي', nameEn: 'Remote / Global', city: 'عن بُعد', districts: ['عن بُعد']),
  ];

  @override
  void initState() {
    super.initState();
    Future.microtask(() {
      if (mounted) context.read<MarketplaceProvider>().loadLocations();
    });
  }

  @override
  Widget build(BuildContext context) {
    final mp = context.watch<MarketplaceProvider>();
    final l10n = context.watch<LocaleProvider>();
    final list = mp.governorates.isNotEmpty ? mp.governorates : _fallbackGovernorates;

    final govNames = [
      if (widget.includeAllOption) 'الكل',
      ...list.map((g) => g.nameAr),
    ];
    final currentGov = govNames.contains(widget.governorate) ? widget.governorate : govNames.first;
    final matchedGov = list.where((g) => g.nameAr == currentGov).firstOrNull;
    final districts = currentGov == 'الكل'
        ? <String>['الكل']
        : (matchedGov?.districts.isNotEmpty == true ? matchedGov!.districts : <String>[currentGov]);
    final currentDistrict = districts.contains(widget.district) ? widget.district : districts.first;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Expanded(
              child: DropdownButtonFormField<String>(
                initialValue: currentGov,
                isExpanded: true,
                decoration: InputDecoration(
                  labelText: l10n.tr('المحافظة', 'Governorate'),
                  prefixIcon: const Icon(Icons.location_city_outlined, size: 20),
                ),
                items: govNames.map((g) {
                  if (g == 'الكل') {
                    return DropdownMenuItem(value: 'الكل', child: Text(l10n.tr('كل المحافظات', 'All Governorates')));
                  }
                  final model = list.where((item) => item.nameAr == g).firstOrNull;
                  final label = l10n.isArabic ? g : (model?.nameEn ?? g);
                  return DropdownMenuItem(value: g, child: Text(label, overflow: TextOverflow.ellipsis));
                }).toList(),
                onChanged: (v) {
                  if (v == null) return;
                  if (v == 'الكل') {
                    widget.onChanged(const DarbLocationSelection(governorate: 'الكل', district: 'الكل', city: 'الكل'));
                    return;
                  }
                  final nextGov = list.where((g) => g.nameAr == v).firstOrNull;
                  final nextDist = nextGov?.districts.isNotEmpty == true ? nextGov!.districts.first : v;
                  final nextCity = nextGov?.city.isNotEmpty == true ? nextGov!.city : v;
                  widget.onChanged(DarbLocationSelection(governorate: v, district: nextDist, city: nextCity));
                },
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: DropdownButtonFormField<String>(
                initialValue: currentDistrict,
                isExpanded: true,
                decoration: InputDecoration(
                  labelText: l10n.tr('المديرية', 'District'),
                ),
                items: districts
                    .map((d) => DropdownMenuItem(
                          value: d,
                          child: Text(d == 'الكل' ? l10n.tr('الكل', 'All') : d, overflow: TextOverflow.ellipsis),
                        ))
                    .toList(),
                onChanged: currentGov == 'الكل'
                    ? null
                    : (v) {
                        if (v == null) return;
                        final nextCity = matchedGov?.city.isNotEmpty == true ? matchedGov!.city : currentGov;
                        widget.onChanged(
                          DarbLocationSelection(governorate: currentGov, district: v, city: nextCity),
                        );
                      },
              ),
            ),
          ],
        ),
        if (widget.showGpsButton) ...[
          const SizedBox(height: 8),
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: OutlinedButton.icon(
              onPressed: () async {
                final messenger = ScaffoldMessenger.of(context);
                final ok = await mp.detectGpsLocation();
                if (!mounted) return;
                messenger.showSnackBar(
                  SnackBar(
                    content: Text(
                      ok
                          ? l10n.tr('تم تحديد إحداثياتك عبر GPS بنجاح', 'GPS coordinates detected')
                          : (mp.errorMessage ?? l10n.tr('تعذر تحديد الموقع', 'GPS unavailable')),
                    ),
                  ),
                );
              },
              icon: Icon(
                mp.currentLat != null ? Icons.gps_fixed : Icons.gps_not_fixed,
                color: mp.currentLat != null ? AppTheme.yemeniGreen : null,
                size: 18,
              ),
              label: Text(
                mp.currentLat != null
                    ? l10n.tr('تم التقاط GPS بنجاح', 'GPS Active')
                    : l10n.tr('تحديد موقعي بالـ GPS', 'Detect GPS Location'),
              ),
            ),
          ),
        ],
      ],
    );
  }
}

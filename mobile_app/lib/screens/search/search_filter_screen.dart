import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../core/l10n/app_strings.dart';
import '../../core/models/models.dart';
import '../../core/providers/marketplace_provider.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/darb_widgets.dart';
import '../requests/create_request_sheet.dart';
import '../services/all_categories_screen.dart';
import '../services/provider_profile_screen.dart';
import '../services/service_card.dart';

class SearchFilterScreen extends StatefulWidget {
  const SearchFilterScreen({super.key});

  @override
  State<SearchFilterScreen> createState() => _SearchFilterScreenState();
}

class _SearchFilterScreenState extends State<SearchFilterScreen> {
  final _searchCtrl = TextEditingController();
  String _mode = 'services'; // 'services' | 'providers' (Path A)
  int? _selectedCategoryId;
  String _selectedGovernorate = 'الكل';
  String _pricingType = '';
  String _deliveryMode = '';
  bool _blueBadgeOnly = false;
  String _sort = '';

  @override
  void initState() {
    super.initState();
    Future.microtask(() {
      if (!mounted) return;
      final mp = context.read<MarketplaceProvider>();
      mp.loadCategories();
      mp.loadLocations();
      if (mp.services.isEmpty) mp.loadServices();
      if (mp.providersDirectory.isEmpty) mp.loadProvidersDirectory();
    });
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  Future<void> _applySearch() async {
    final mp = context.read<MarketplaceProvider>();
    if (_sort == 'nearest' && mp.currentLat == null) {
      await mp.detectGpsLocation();
    }
    if (_mode == 'providers') {
      await mp.loadProvidersDirectory(
        query: _searchCtrl.text,
        categoryId: _selectedCategoryId,
        governorate: _selectedGovernorate,
        workMode: _deliveryMode,
        blueBadgeOnly: _blueBadgeOnly,
        sort: _sort.isEmpty ? 'top_rated' : _sort,
      );
    } else {
      await mp.loadServices(
        query: _searchCtrl.text,
        categoryId: _selectedCategoryId,
        governorate: _selectedGovernorate,
        pricingType: _pricingType,
        deliveryMode: _deliveryMode,
        verifiedOnly: _blueBadgeOnly,
        sort: _sort,
      );
    }
  }

  void _openFilterSheet(LocaleProvider l10n, MarketplaceProvider mp) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheetState) {
          final govs = ['الكل', ...mp.governorates.map((g) => g.nameAr)];
          return Padding(
            padding: const EdgeInsets.fromLTRB(20, 20, 20, 28),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  l10n.tr('تصفية وترتيب النتائج', 'Filter & Sort Results'),
                  style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
                ),
                const SizedBox(height: 14),
                DropdownButtonFormField<String>(
                  initialValue: govs.contains(_selectedGovernorate) ? _selectedGovernorate : 'الكل',
                  decoration: InputDecoration(labelText: l10n.tr('المحافظة', 'Governorate')),
                  items: govs
                      .map((g) => DropdownMenuItem(
                            value: g,
                            child: Text(g == 'الكل' ? l10n.tr('كل المحافظات', 'All Governorates') : g),
                          ))
                      .toList(),
                  onChanged: (v) {
                    if (v != null) setSheetState(() => _selectedGovernorate = v);
                  },
                ),
                const SizedBox(height: 12),
                DropdownButtonFormField<String>(
                  initialValue: _deliveryMode,
                  decoration: InputDecoration(labelText: l10n.tr('طريقة تقديم الخدمة', 'Delivery Mode')),
                  items: [
                    DropdownMenuItem(value: '', child: Text(l10n.tr('الكل (عن بُعد وحضوري)', 'All Modes'))),
                    DropdownMenuItem(value: 'remote', child: Text(l10n.tr('عن بُعد (أونلاين)', 'Remote'))),
                    DropdownMenuItem(value: 'onsite', child: Text(l10n.tr('حضوري / ميداني', 'On-site'))),
                  ],
                  onChanged: (v) {
                    if (v != null) setSheetState(() => _deliveryMode = v);
                  },
                ),
                if (_mode == 'services') ...[
                  const SizedBox(height: 12),
                  DropdownButtonFormField<String>(
                    initialValue: _pricingType,
                    decoration: InputDecoration(labelText: l10n.tr('نوع التسعير', 'Pricing Type')),
                    items: [
                      DropdownMenuItem(value: '', child: Text(l10n.tr('الكل', 'All'))),
                      DropdownMenuItem(value: 'fixed', child: Text(l10n.tr('سعر ثابت', 'Fixed'))),
                      DropdownMenuItem(value: 'negotiable', child: Text(l10n.tr('قابل للتفاوض', 'Negotiable'))),
                      DropdownMenuItem(value: 'inspection', child: Text(l10n.tr('بعد المعاينة', 'Inspection'))),
                    ],
                    onChanged: (v) {
                      if (v != null) setSheetState(() => _pricingType = v);
                    },
                  ),
                ],
                const SizedBox(height: 10),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  value: _blueBadgeOnly,
                  onChanged: (v) => setSheetState(() => _blueBadgeOnly = v),
                  title: Text(l10n.tr('حسابات الشارة الزرقاء الموثّقة فقط', 'Blue Verified Badge Only')),
                ),
                const SizedBox(height: 8),
                DropdownButtonFormField<String>(
                  initialValue: _sort,
                  decoration: InputDecoration(labelText: l10n.tr('ترتيب حسب', 'Sort By')),
                  items: [
                    DropdownMenuItem(value: '', child: Text(l10n.tr('الافتراضي (الأعلى أولوية)', 'Default'))),
                    DropdownMenuItem(value: 'nearest', child: Text(l10n.tr('الأقرب لي (GPS)', 'Nearest (GPS)'))),
                    DropdownMenuItem(value: 'top_rated', child: Text(l10n.tr('الأعلى تقييماً', 'Top Rated'))),
                    if (_mode == 'services')
                      DropdownMenuItem(value: 'price_asc', child: Text(l10n.tr('الأقل سعراً', 'Lowest Price'))),
                  ],
                  onChanged: (v) {
                    if (v != null) setSheetState(() => _sort = v);
                  },
                ),
                const SizedBox(height: 16),
                Row(
                  children: [
                    TextButton(
                      onPressed: () {
                        setState(() {
                          _selectedCategoryId = null;
                          _selectedGovernorate = 'الكل';
                          _pricingType = '';
                          _deliveryMode = '';
                          _blueBadgeOnly = false;
                          _sort = '';
                        });
                        Navigator.pop(ctx);
                        _applySearch();
                      },
                      child: Text(l10n.tr('مسح التصفية', 'Reset')),
                    ),
                    const Spacer(),
                    FilledButton(
                      onPressed: () {
                        Navigator.pop(ctx);
                        setState(() {});
                        _applySearch();
                      },
                      child: Text(l10n.tr('تطبيق التصفية', 'Apply')),
                    ),
                  ],
                ),
              ],
            ),
          );
        },
      ),
    );
  }

  Widget _buildProviderDirectoryCard(ProviderDirectoryModel p, LocaleProvider l10n, Color secondaryColor) {
    return DarbCard(
      onTap: () => Navigator.of(context).push(
        MaterialPageRoute(builder: (_) => ProviderProfileScreen(providerId: p.id)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              CircleAvatar(
                radius: 22,
                backgroundColor: AppTheme.yemeniGreen.withValues(alpha: 0.12),
                child: const Icon(Icons.person_outline, color: AppTheme.yemeniGreen),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Flexible(
                          child: Text(p.fullName, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15)),
                        ),
                        if (p.hasBlueBadge) ...[
                          const SizedBox(width: 4),
                          const Icon(Icons.verified, size: 17, color: Colors.blue),
                        ] else if (p.isVerified) ...[
                          const SizedBox(width: 4),
                          const Icon(Icons.verified_user_outlined, size: 16, color: AppTheme.yemeniGreen),
                        ],
                      ],
                    ),
                    Text(
                      p.specialty,
                      style: const TextStyle(fontSize: 12, color: AppTheme.yemeniGreen, fontWeight: FontWeight.w600),
                    ),
                  ],
                ),
              ),
              Column(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Icon(Icons.star, size: 14, color: AppTheme.starColor),
                      const SizedBox(width: 3),
                      Text('${p.averageRating.toStringAsFixed(1)} (${p.totalReviews})',
                          style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 12)),
                    ],
                  ),
                  Text('${p.commitmentScore}% التزام', style: TextStyle(fontSize: 11, color: secondaryColor)),
                ],
              ),
            ],
          ),
          if (p.bio.isNotEmpty) ...[
            const SizedBox(height: 8),
            Text(p.bio, maxLines: 2, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12, color: secondaryColor)),
          ],
          const SizedBox(height: 8),
          Wrap(
            spacing: 6,
            runSpacing: 4,
            children: [
              DarbStatusChip(
                label: p.governorate == p.city ? p.governorate : '${p.governorate} - ${p.city}',
                color: AppTheme.yemeniGreen,
                icon: Icons.location_on_outlined,
              ),
              DarbStatusChip(
                label: p.workMode == 'remote'
                    ? l10n.tr('عن بُعد', 'Remote')
                    : (p.workMode == 'onsite' ? l10n.tr('حضوري', 'On-site') : l10n.tr('حضوري وعن بُعد', 'Both')),
                color: Colors.blueGrey,
              ),
              DarbStatusChip(label: '${p.portfolioCount} أعمال', color: AppTheme.darbGold),
              if (p.distanceKm != null)
                DarbStatusChip(label: '${p.distanceKm} كم', color: Colors.teal),
            ],
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final mp = context.watch<MarketplaceProvider>();
    final l10n = context.watch<LocaleProvider>();
    final secondaryColor = Theme.of(context).colorScheme.onSurfaceVariant;

    return RefreshIndicator(
      onRefresh: _applySearch,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
        children: [
          SegmentedButton<String>(
            segments: [
              ButtonSegment(value: 'services', label: Text(l10n.tr('الخدمات', 'Services')), icon: const Icon(Icons.handyman_outlined)),
              ButtonSegment(value: 'providers', label: Text(l10n.tr('دليل المختصين', 'Providers')), icon: const Icon(Icons.groups_outlined)),
            ],
            selected: {_mode},
            onSelectionChanged: (val) {
              setState(() => _mode = val.first);
              _applySearch();
            },
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _searchCtrl,
                  onSubmitted: (_) => _applySearch(),
                  decoration: InputDecoration(
                    hintText: _mode == 'providers'
                        ? l10n.tr('ابحث باسم المختص أو خبرته...', 'Search specialist name or skill...')
                        : l10n.tr('ابحث عن خدمة أو مقدم خدمة...', 'Search service or provider...'),
                    prefixIcon: const Icon(Icons.search),
                    suffixIcon: _searchCtrl.text.isNotEmpty
                        ? IconButton(
                            icon: const Icon(Icons.clear),
                            onPressed: () {
                              _searchCtrl.clear();
                              _applySearch();
                            },
                          )
                        : null,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              SizedBox(
                height: 48,
                child: FilledButton.tonalIcon(
                  onPressed: () => _openFilterSheet(l10n, mp),
                  icon: const Icon(Icons.tune),
                  label: Text(l10n.tr('فلتر', 'Filter')),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          SizedBox(
            height: 44,
            child: ListView(
              scrollDirection: Axis.horizontal,
              children: [
                Padding(
                  padding: const EdgeInsetsDirectional.only(end: 6),
                  child: ActionChip(
                    avatar: const Icon(Icons.grid_view_rounded, size: 16),
                    label: Text(l10n.tr('كل الأقسام', 'All Categories')),
                    onPressed: () async {
                      final picked = await Navigator.of(context).push(
                        MaterialPageRoute(builder: (_) => const AllCategoriesScreen()),
                      );
                      if (picked != null && mounted) {
                        setState(() => _selectedCategoryId = picked.id);
                        _applySearch();
                      }
                    },
                  ),
                ),
                Padding(
                  padding: const EdgeInsetsDirectional.only(end: 6),
                  child: FilterChip(
                    showCheckmark: false,
                    avatar: const Icon(Icons.verified, size: 16, color: Colors.blue),
                    label: Text(l10n.tr('موثّقون', 'Verified'), style: const TextStyle(fontSize: 12)),
                    selected: _blueBadgeOnly,
                    onSelected: (v) {
                      setState(() => _blueBadgeOnly = v);
                      _applySearch();
                    },
                  ),
                ),
                ...mp.categories.take(8).map((c) => Padding(
                      padding: const EdgeInsetsDirectional.only(end: 6),
                      child: ChoiceChip(
                        avatar: Icon(categoryIconData(c.iconName), size: 15),
                        label: Text(c.localizedName(l10n.isArabic), style: const TextStyle(fontSize: 12)),
                        selected: _selectedCategoryId == c.id,
                        onSelected: (v) {
                          setState(() => _selectedCategoryId = v ? c.id : null);
                          _applySearch();
                        },
                      ),
                    )),
              ],
            ),
          ),
          const SizedBox(height: 14),
          if (mp.isLoading) ...[
            const DarbSkeletonCard(),
            const DarbSkeletonCard(),
          ] else if (mp.errorMessage != null)
            DarbErrorState(
              message: mp.errorMessage!,
              retryLabel: l10n.tr('إعادة المحاولة', 'Retry'),
              onRetry: _applySearch,
            )
          else if (_mode == 'providers') ...[
            if (mp.providersDirectory.isEmpty)
              DarbEmptyState(
                icon: Icons.person_search_outlined,
                title: l10n.tr('لم نعثر على مختصين مطابقين. يمكنك إرسال طلب مباشر ليصل للجميع!', 'No matching providers found.'),
                actionLabel: l10n.tr('رفع طلب', 'Create Request'),
                onAction: () => showCreateRequestSheet(context, initialCategoryId: _selectedCategoryId),
              )
            else
              ...mp.providersDirectory.map((p) => _buildProviderDirectoryCard(p, l10n, secondaryColor)),
          ] else ...[
            if (mp.services.isEmpty)
              DarbEmptyState(
                icon: Icons.search_off_rounded,
                title: l10n.tr(
                  'لم نعثر على خدمات مطابقة. يمكنك إرسال طلب مباشر لجميع المختصين!',
                  'No matching services found. Broadcast a request to all specialists!',
                ),
                actionLabel: l10n.tr('إنشاء طلب', 'Create Request'),
                onAction: () => showCreateRequestSheet(context, initialCategoryId: _selectedCategoryId),
              )
            else
              ...mp.services.map((s) => DarbServiceCard(service: s)),
          ],
        ],
      ),
    );
  }
}

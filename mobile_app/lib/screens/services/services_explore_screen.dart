import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../core/l10n/app_strings.dart';
import '../../core/providers/marketplace_provider.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/darb_widgets.dart';
import '../requests/create_request_sheet.dart';
import 'all_categories_screen.dart';
import 'service_card.dart';

class ServicesExploreScreen extends StatefulWidget {
  final VoidCallback? onOpenSearchTab;

  const ServicesExploreScreen({super.key, this.onOpenSearchTab});

  @override
  State<ServicesExploreScreen> createState() => _ServicesExploreScreenState();
}

class _ServicesExploreScreenState extends State<ServicesExploreScreen> {
  int? _selectedCategoryId;

  @override
  void initState() {
    super.initState();
    Future.microtask(() => _loadAll());
  }

  Future<void> _loadAll() async {
    if (!mounted) return;
    final mp = context.read<MarketplaceProvider>();
    await Future.wait([
      mp.loadCategories(),
      mp.loadLocations(),
      mp.loadAds(),
      mp.loadServices(categoryId: _selectedCategoryId),
    ]);
  }

  @override
  Widget build(BuildContext context) {
    final mp = context.watch<MarketplaceProvider>();
    final l10n = context.watch<LocaleProvider>();
    final theme = Theme.of(context);
    final secondaryColor = theme.colorScheme.onSurfaceVariant;
    final quickCategories = mp.categories.take(8).toList();

    return RefreshIndicator(
      onRefresh: _loadAll,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
        children: [
          // Search Bar Trigger -> Switches to Search & Filter Tab (#14)
          InkWell(
            borderRadius: BorderRadius.circular(8),
            onTap: widget.onOpenSearchTab,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
              decoration: BoxDecoration(
                color: theme.colorScheme.surface,
                borderRadius: BorderRadius.circular(8),
                border: Border.all(color: theme.colorScheme.outlineVariant),
              ),
              child: Row(
                children: [
                  Icon(Icons.search, color: secondaryColor),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      l10n.tr('ابحث عن خدمة، تخصص، أو محافظة...', 'Search any service, specialty, or governorate...'),
                      style: TextStyle(color: secondaryColor, fontSize: 13),
                    ),
                  ),
                  Icon(Icons.tune, color: theme.colorScheme.primary, size: 20),
                ],
              ),
            ),
          ),
          const SizedBox(height: 14),

          // Hero Broadcast CTA (Single Primary Button on Home)
          Container(
            padding: const EdgeInsets.all(18),
            decoration: BoxDecoration(
              gradient: const LinearGradient(
                colors: [AppTheme.primaryDark, AppTheme.yemeniGreen],
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
              ),
              borderRadius: BorderRadius.circular(12),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  l10n.tr('تحتاج خدمة أو مختصاً الآن؟', 'Need any service or specialist now?'),
                  style: const TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.w800),
                ),
                const SizedBox(height: 6),
                Text(
                  l10n.tr(
                    'أرسل طلبك ليصل فوراً لكل المتخصصين في نفس القسم ومدينتك لتختار العرض الأنسب.',
                    'Broadcast your request to all specialists in the department & compare their offers.',
                  ),
                  style: TextStyle(color: Colors.white.withValues(alpha: 0.88), fontSize: 13),
                ),
                const SizedBox(height: 14),
                SizedBox(
                  height: 52,
                  width: double.infinity,
                  child: FilledButton.icon(
                    style: FilledButton.styleFrom(
                      backgroundColor: AppTheme.darbGold,
                      foregroundColor: Colors.white,
                    ),
                    onPressed: () => showCreateRequestSheet(context, initialCategoryId: _selectedCategoryId),
                    icon: const Icon(Icons.campaign_outlined),
                    label: Text(l10n.tr('أرسل طلباً للمتخصصين الآن', 'Broadcast Request Now')),
                  ),
                ),
              ],
            ),
          ),

          // Sponsored Ads Strip
          if (mp.ads.isNotEmpty) ...[
            const SizedBox(height: 16),
            SizedBox(
              height: 106,
              child: ListView.builder(
                scrollDirection: Axis.horizontal,
                itemCount: mp.ads.length,
                itemBuilder: (context, idx) {
                  final ad = mp.ads[idx];
                  final bg = AppTheme.parseHexColor(ad.colorHex);
                  return Container(
                    width: 270,
                    margin: const EdgeInsetsDirectional.only(end: 10),
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: bg.withValues(alpha: 0.1),
                      borderRadius: BorderRadius.circular(8),
                      border: Border.all(color: bg.withValues(alpha: 0.35)),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Row(
                          children: [
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                              decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(6)),
                              child: Text(ad.badgeText, style: const TextStyle(color: Colors.white, fontSize: 10)),
                            ),
                            const Spacer(),
                            Text(ad.targetCity, style: TextStyle(fontSize: 11, color: secondaryColor)),
                          ],
                        ),
                        const SizedBox(height: 6),
                        Text(
                          l10n.isArabic ? ad.titleAr : ad.titleEn,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13),
                        ),
                        Text(
                          l10n.isArabic ? ad.subtitleAr : ad.subtitleEn,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(fontSize: 11, color: secondaryColor),
                        ),
                      ],
                    ),
                  );
                },
              ),
            ),
          ],

          // Quick Categories Grid Header -> #11 All Categories
          const SizedBox(height: 18),
          Row(
            children: [
              Text(
                l10n.tr('الأقسام السريعة', 'Quick Categories'),
                style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
              ),
              const Spacer(),
              TextButton(
                onPressed: () {
                  Navigator.of(context).push(
                    MaterialPageRoute(
                      builder: (_) => AllCategoriesScreen(
                        onCategorySelected: (cat) {
                          setState(() => _selectedCategoryId = cat.id);
                          mp.loadServices(categoryId: cat.id);
                        },
                      ),
                    ),
                  );
                },
                child: Text(l10n.tr('عرض الكل (${mp.categories.length})', 'See All (${mp.categories.length})')),
              ),
            ],
          ),
          const SizedBox(height: 8),
          SizedBox(
            height: 92,
            child: ListView.builder(
              scrollDirection: Axis.horizontal,
              itemCount: quickCategories.length + 1,
              itemBuilder: (context, index) {
                if (index == 0) {
                  final selected = _selectedCategoryId == null;
                  return _QuickCategoryCircle(
                    icon: Icons.apps_rounded,
                    label: l10n.tr('الكل', 'All'),
                    selected: selected,
                    onTap: () {
                      setState(() => _selectedCategoryId = null);
                      mp.loadServices();
                    },
                  );
                }
                final cat = quickCategories[index - 1];
                return _QuickCategoryCircle(
                  icon: categoryIconData(cat.iconName),
                  label: cat.localizedName(l10n.isArabic),
                  selected: _selectedCategoryId == cat.id,
                  onTap: () {
                    setState(() => _selectedCategoryId = cat.id);
                    mp.loadServices(categoryId: cat.id);
                  },
                );
              },
            ),
          ),

          const SizedBox(height: 14),
          Row(
            children: [
              Text(
                l10n.tr('الخدمات المتاحة', 'Available Services'),
                style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
              ),
              const Spacer(),
              if (widget.onOpenSearchTab != null)
                TextButton.icon(
                  onPressed: widget.onOpenSearchTab,
                  icon: const Icon(Icons.filter_list, size: 16),
                  label: Text(l10n.tr('تصفية متقدمة', 'Advanced Filter')),
                ),
            ],
          ),
          const SizedBox(height: 8),

          if (mp.isLoading) ...[
            const DarbSkeletonCard(),
            const DarbSkeletonCard(),
            const DarbSkeletonCard(),
          ] else if (mp.errorMessage != null)
            DarbErrorState(
              message: mp.errorMessage!,
              retryLabel: l10n.tr('إعادة المحاولة', 'Retry'),
              onRetry: _loadAll,
            )
          else if (mp.services.isEmpty)
            DarbEmptyState(
              icon: Icons.handyman_outlined,
              title: l10n.tr(
                'لا توجد خدمات جاهزة مطابقة حالياً — ابعث طلبك ليصلك عروض المتخصصين!',
                'No matching services right now — broadcast your request to specialists!',
              ),
              actionLabel: l10n.tr('إرسال طلب الآن', 'Create Request'),
              onAction: () => showCreateRequestSheet(context, initialCategoryId: _selectedCategoryId),
            )
          else
            ...mp.services.map((s) => DarbServiceCard(service: s)),
        ],
      ),
    );
  }
}

class _QuickCategoryCircle extends StatelessWidget {
  final IconData icon;
  final String label;
  final bool selected;
  final VoidCallback onTap;

  const _QuickCategoryCircle({
    required this.icon,
    required this.label,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return InkWell(
      borderRadius: BorderRadius.circular(10),
      onTap: onTap,
      child: Container(
        width: 78,
        padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 4),
        child: Column(
          children: [
            CircleAvatar(
              radius: 26,
              backgroundColor: selected
                  ? theme.colorScheme.primary
                  : theme.colorScheme.primary.withValues(alpha: 0.1),
              child: Icon(
                icon,
                color: selected ? Colors.white : theme.colorScheme.primary,
                size: 22,
              ),
            ),
            const SizedBox(height: 6),
            Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              textAlign: TextAlign.center,
              style: TextStyle(
                fontSize: 11,
                fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

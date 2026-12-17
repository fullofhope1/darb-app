import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../core/l10n/app_strings.dart';
import '../../core/models/models.dart';
import '../../core/providers/marketplace_provider.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/darb_widgets.dart';

class AllCategoriesScreen extends StatefulWidget {
  final ValueChanged<CategoryModel>? onCategorySelected;

  const AllCategoriesScreen({super.key, this.onCategorySelected});

  @override
  State<AllCategoriesScreen> createState() => _AllCategoriesScreenState();
}

class _AllCategoriesScreenState extends State<AllCategoriesScreen> {
  String _search = '';

  @override
  void initState() {
    super.initState();
    Future.microtask(() {
      if (mounted) context.read<MarketplaceProvider>().loadCategories();
    });
  }

  @override
  Widget build(BuildContext context) {
    final mp = context.watch<MarketplaceProvider>();
    final l10n = context.watch<LocaleProvider>();
    final filtered = mp.categories.where((c) {
      if (_search.trim().isEmpty) return true;
      final q = _search.trim().toLowerCase();
      return c.nameAr.toLowerCase().contains(q) ||
          c.nameEn.toLowerCase().contains(q) ||
          c.descriptionAr.toLowerCase().contains(q) ||
          c.descriptionEn.toLowerCase().contains(q);
    }).toList();

    return Scaffold(
      appBar: AppBar(
        title: Text(l10n.tr('جميع الأقسام (${mp.categories.length})', 'All Categories (${mp.categories.length})')),
      ),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
            child: TextField(
              onChanged: (v) => setState(() => _search = v),
              decoration: InputDecoration(
                hintText: l10n.tr('ابحث عن تخصص أو مجال...', 'Filter categories...'),
                prefixIcon: const Icon(Icons.search),
              ),
            ),
          ),
          Expanded(
            child: mp.categories.isEmpty
                ? ListView.builder(
                    padding: const EdgeInsets.all(16),
                    itemCount: 5,
                    itemBuilder: (_, __) => const DarbSkeletonCard(),
                  )
                : filtered.isEmpty
                    ? DarbEmptyState(
                        icon: Icons.category_outlined,
                        title: l10n.tr('لا توجد أقسام مطابقة لبحثك', 'No matching categories'),
                      )
                    : GridView.builder(
                        padding: const EdgeInsets.all(16),
                        gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                          crossAxisCount: 2,
                          mainAxisSpacing: 12,
                          crossAxisSpacing: 12,
                          childAspectRatio: 1.08,
                        ),
                        itemCount: filtered.length,
                        itemBuilder: (context, idx) {
                          final cat = filtered[idx];
                          final desc = l10n.isArabic ? cat.descriptionAr : cat.descriptionEn;
                          return DarbCard(
                            margin: EdgeInsets.zero,
                            padding: const EdgeInsets.all(12),
                            onTap: () {
                              if (widget.onCategorySelected != null) {
                                widget.onCategorySelected!(cat);
                              }
                              Navigator.pop(context, cat);
                            },
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  children: [
                                    CircleAvatar(
                                      radius: 20,
                                      backgroundColor: AppTheme.yemeniGreen.withValues(alpha: 0.12),
                                      child: Icon(categoryIconData(cat.iconName), color: AppTheme.yemeniGreen, size: 20),
                                    ),
                                    const Spacer(),
                                    if (cat.isSensitive)
                                      Container(
                                        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                        decoration: BoxDecoration(
                                          color: AppTheme.darbGold.withValues(alpha: 0.18),
                                          borderRadius: BorderRadius.circular(6),
                                        ),
                                        child: Text(
                                          l10n.tr('يتطلب توثيق', 'KYC'),
                                          style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w700),
                                        ),
                                      ),
                                  ],
                                ),
                                const SizedBox(height: 10),
                                Text(
                                  cat.localizedName(l10n.isArabic),
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14),
                                ),
                                const SizedBox(height: 4),
                                Text(
                                  desc,
                                  maxLines: 2,
                                  overflow: TextOverflow.ellipsis,
                                  style: TextStyle(fontSize: 11, color: Theme.of(context).colorScheme.onSurfaceVariant),
                                ),
                                const Spacer(),
                                Text(
                                  l10n.tr('${cat.serviceCount} خدمة • ${cat.providersCount} مختص', '${cat.serviceCount} services • ${cat.providersCount} pros'),
                                  style: const TextStyle(fontSize: 11, color: AppTheme.yemeniGreen, fontWeight: FontWeight.w600),
                                ),
                              ],
                            ),
                          );
                        },
                      ),
          ),
        ],
      ),
    );
  }
}

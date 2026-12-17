import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../core/l10n/app_strings.dart';
import '../../core/models/models.dart';
import '../../core/providers/marketplace_provider.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/darb_widgets.dart';
import '../requests/chat_screen.dart';
import '../requests/create_request_sheet.dart';

class ProviderProfileScreen extends StatefulWidget {
  final int providerId;

  const ProviderProfileScreen({super.key, required this.providerId});

  @override
  State<ProviderProfileScreen> createState() => _ProviderProfileScreenState();
}

class _ProviderProfileScreenState extends State<ProviderProfileScreen> {
  late Future<Map<String, dynamic>> _future;

  @override
  void initState() {
    super.initState();
    _reload();
    Future.microtask(() {
      if (mounted) context.read<MarketplaceProvider>().loadFavorites();
    });
  }

  void _reload() {
    _future = context.read<MarketplaceProvider>().getProviderProfile(widget.providerId);
  }

  void _openInquirySheet(String providerName, LocaleProvider l10n) {
    final msgCtrl = TextEditingController();
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(l10n.tr('تواصل واستفسار مع $providerName', 'Inquire with $providerName')),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              l10n.tr(
                'لأمانك: يتم إخفاء أرقام الهاتف والروابط تلقائياً في محادثات الاستفسار قبل الاتفاق الرسمي.',
                'Safety: Phone numbers and links are automatically masked in pre-agreement chats.',
              ),
              style: const TextStyle(fontSize: 12, color: Colors.orange),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: msgCtrl,
              maxLines: 3,
              decoration: InputDecoration(
                labelText: l10n.tr('اكتب استفسارك للمزود', 'Write your inquiry'),
              ),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: Text(l10n.tr('إلغاء', 'Cancel'))),
          FilledButton(
            onPressed: () async {
              final text = msgCtrl.text.trim();
              if (text.length < 2) return;
              final mp = context.read<MarketplaceProvider>();
              final messenger = ScaffoldMessenger.of(context);
              final nav = Navigator.of(context);
              final convId = await mp.startInquiryChat(providerId: widget.providerId, message: text);
              if (!ctx.mounted) return;
              Navigator.pop(ctx);
              if (convId != null) {
                nav.push(
                  MaterialPageRoute(
                    builder: (_) => ChatScreen(
                      conversationId: convId,
                      isAgreed: false,
                      title: '${l10n.tr('استفسار:', 'Inquiry:')} $providerName',
                    ),
                  ),
                );
              } else {
                messenger.showSnackBar(SnackBar(content: Text(mp.errorMessage ?? 'Error')));
              }
            },
            child: Text(l10n.tr('بدء المحادثة', 'Start Chat')),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.watch<LocaleProvider>();
    final mp = context.watch<MarketplaceProvider>();
    final secondaryColor = Theme.of(context).colorScheme.onSurfaceVariant;
    final isFav = mp.isFavorite('provider', widget.providerId);

    return Scaffold(
      appBar: AppBar(
        title: Text(l10n.tr('ملف مقدم الخدمة', 'Specialist Profile')),
        actions: [
          IconButton(
            tooltip: l10n.tr('المفضلة', 'Favorite'),
            icon: Icon(isFav ? Icons.favorite : Icons.favorite_border, color: isFav ? Colors.red : null),
            onPressed: () => mp.toggleFavorite('provider', widget.providerId),
          ),
          PopupMenuButton<String>(
            onSelected: (v) async {
              if (v == 'block') {
                final messenger = ScaffoldMessenger.of(context);
                final ok = await mp.blockUser(widget.providerId, reason: 'حظر من الملف الشخصي');
                if (!mounted) return;
                messenger.showSnackBar(
                  SnackBar(content: Text(ok ? l10n.tr('تم حظر المستخدم ومنع التواصل معه.', 'User blocked.') : 'Error')),
                );
              }
            },
            itemBuilder: (_) => [
              PopupMenuItem(value: 'block', child: Text(l10n.tr('حظر المستخدم', 'Block User'))),
            ],
          ),
        ],
      ),
      body: FutureBuilder<Map<String, dynamic>>(
        future: _future,
        builder: (context, snapshot) {
          if (snapshot.connectionState == ConnectionState.waiting) {
            return ListView(
              padding: const EdgeInsets.all(16),
              children: const [DarbSkeletonCard(), DarbSkeletonCard()],
            );
          }
          if (snapshot.hasError || !snapshot.hasData) {
            return DarbErrorState(
              message: '${snapshot.error}',
              retryLabel: l10n.tr('إعادة المحاولة', 'Retry'),
              onRetry: () => setState(_reload),
            );
          }

          final provider = snapshot.data!['provider'] as Map<String, dynamic>;
          final departments = snapshot.data!['departments'] as List<dynamic>? ?? const [];
          final services = snapshot.data!['services'] as List<dynamic>? ?? const [];
          final portfolio = snapshot.data!['portfolio'] as List<dynamic>? ?? const [];
          final reviews = snapshot.data!['reviews'] as List<dynamic>? ?? const [];
          final firstDeptId = departments.isNotEmpty ? (departments.first['id'] as num?)?.toInt() : null;
          final hasBlueBadge = provider['hasBlueBadge'] == true || provider['blueBadgeStatus'] == 'active';

          return ListView(
            padding: const EdgeInsets.all(16),
            children: [
              DarbCard(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        CircleAvatar(
                          radius: 26,
                          backgroundColor: AppTheme.yemeniGreen.withValues(alpha: 0.14),
                          child: const Icon(Icons.person, color: AppTheme.yemeniGreen),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  Flexible(
                                    child: Text(
                                      provider['fullName']?.toString() ?? '',
                                      style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
                                    ),
                                  ),
                                  if (hasBlueBadge) ...[
                                    const SizedBox(width: 6),
                                    const Icon(Icons.verified, color: Colors.blue, size: 20),
                                  ] else if (provider['isVerified'] == true) ...[
                                    const SizedBox(width: 6),
                                    const Icon(Icons.verified_user, color: AppTheme.yemeniGreen, size: 18),
                                  ],
                                ],
                              ),
                              const SizedBox(height: 2),
                              Text(
                                provider['specialty']?.toString() ?? '',
                                style: const TextStyle(color: AppTheme.yemeniGreen, fontWeight: FontWeight.w600),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    Wrap(
                      spacing: 8,
                      runSpacing: 6,
                      children: [
                        DarbStatusChip(
                          label: '${provider['city']}',
                          icon: Icons.location_on_outlined,
                          color: AppTheme.yemeniGreen,
                        ),
                        DarbStatusChip(
                          label: '${provider['averageRating']} (${provider['totalReviews']}) تقييم',
                          icon: Icons.star,
                          color: AppTheme.darbGold,
                        ),
                        DarbStatusChip(
                          label: '${provider['commitmentScore'] ?? 100}% التزام',
                          color: Colors.teal,
                        ),
                        DarbStatusChip(
                          label: '${provider['completedOrdersCount'] ?? 0} طلب منجز',
                          color: Colors.blueGrey,
                        ),
                      ],
                    ),
                    if ((provider['bio']?.toString() ?? '').isNotEmpty) ...[
                      const SizedBox(height: 10),
                      Text(provider['bio'].toString()),
                    ],
                    if (departments.isNotEmpty) ...[
                      const SizedBox(height: 10),
                      Wrap(
                        spacing: 6,
                        runSpacing: 6,
                        children: departments
                            .map((d) => DarbStatusChip(
                                  label: l10n.isArabic ? d['nameAr'].toString() : d['nameEn'].toString(),
                                  color: AppTheme.yemeniGreen,
                                ))
                            .toList(),
                      ),
                    ],
                    const SizedBox(height: 14),
                    Row(
                      children: [
                        Expanded(
                          child: OutlinedButton.icon(
                            onPressed: () => _openInquirySheet(provider['fullName']?.toString() ?? '', l10n),
                            icon: const Icon(Icons.chat_outlined),
                            label: Text(l10n.tr('تواصل واستفسار', 'Inquiry Chat')),
                          ),
                        ),
                        if (firstDeptId != null) ...[
                          const SizedBox(width: 8),
                          Expanded(
                            child: FilledButton.icon(
                              onPressed: () => showCreateRequestSheet(context, initialCategoryId: firstDeptId),
                              icon: const Icon(Icons.campaign_outlined),
                              label: Text(l10n.tr('أرسل طلب', 'Send Request')),
                            ),
                          ),
                        ],
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 8),
              Text(
                '${l10n.tr('معرض الأعمال والخبرات (Portfolio)', 'Portfolio & Past Work')} (${portfolio.length})',
                style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
              ),
              const SizedBox(height: 8),
              if (portfolio.isEmpty)
                DarbEmptyState(
                  icon: Icons.collections_bookmark_outlined,
                  title: l10n.tr('لم يُضف المزود نماذج أعمال سابقة بعد.', 'No portfolio items yet.'),
                )
              else
                ...portfolio.map((item) {
                  final p = PortfolioItemModel.fromJson(item as Map<String, dynamic>);
                  return DarbCard(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        if (p.mediaFileId != null) ...[
                          DarbProtectedImage(
                            mediaId: p.mediaFileId!,
                            width: double.infinity,
                            height: 160,
                            borderRadius: 10,
                          ),
                          const SizedBox(height: 10),
                        ],
                        Row(
                          children: [
                            Expanded(child: Text(p.title, style: const TextStyle(fontWeight: FontWeight.w700))),
                            if (p.completedLabel.isNotEmpty)
                              DarbStatusChip(label: p.completedLabel, color: AppTheme.darbGold),
                          ],
                        ),
                        const SizedBox(height: 4),
                        Text(p.description, style: TextStyle(fontSize: 13, color: secondaryColor)),
                      ],
                    ),
                  );
                }),
              const SizedBox(height: 8),
              Text(
                '${l10n.tr('الخدمات المقدمة', 'Services')} (${services.length})',
                style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
              ),
              const SizedBox(height: 8),
              if (services.isEmpty)
                DarbEmptyState(
                  icon: Icons.work_outline,
                  title: l10n.tr('لا توجد خدمات منشورة لهذا المختص.', 'No published services yet.'),
                )
              else
                ...services.map((s) {
                  final serviceMap = s as Map<String, dynamic>;
                  return DarbCard(
                    child: Row(
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(serviceMap['title']?.toString() ?? '', style: const TextStyle(fontWeight: FontWeight.w700)),
                              const SizedBox(height: 4),
                              Text(
                                '${serviceMap['categoryName']} • ${serviceMap['city']} • ${serviceMap['price']} ${serviceMap['currency'] ?? 'USD'}',
                                style: TextStyle(fontSize: 12, color: secondaryColor),
                              ),
                            ],
                          ),
                        ),
                        OutlinedButton(
                          onPressed: () => showCreateRequestSheet(
                            context,
                            targetService: ServiceModel.fromJson({
                              ...serviceMap,
                              'providerId': widget.providerId,
                              'providerName': provider['fullName'] ?? '',
                            }),
                          ),
                          child: Text(l10n.tr('طلب', 'Request')),
                        ),
                      ],
                    ),
                  );
                }),
              const SizedBox(height: 8),
              Text(
                '${l10n.tr('آراء العملاء', 'Reviews')} (${reviews.length})',
                style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
              ),
              const SizedBox(height: 8),
              if (reviews.isEmpty)
                DarbEmptyState(
                  icon: Icons.rate_review_outlined,
                  title: l10n.tr('لا توجد تقييمات حتى الآن.', 'No reviews yet.'),
                )
              else
                ...reviews.map((r) => DarbCard(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Expanded(
                                child: Text(
                                  '${r['reviewerName']}',
                                  style: const TextStyle(fontWeight: FontWeight.w700),
                                ),
                              ),
                              const Icon(Icons.star, size: 15, color: AppTheme.darbGold),
                              const SizedBox(width: 3),
                              Text('${r['rating']}/5', style: const TextStyle(fontWeight: FontWeight.w700)),
                            ],
                          ),
                          const SizedBox(height: 4),
                          Text(r['comment']?.toString() ?? '', style: TextStyle(color: secondaryColor)),
                        ],
                      ),
                    )),
            ],
          );
        },
      ),
    );
  }
}

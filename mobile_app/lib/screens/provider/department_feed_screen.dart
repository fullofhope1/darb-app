import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../core/l10n/app_strings.dart';
import '../../core/models/models.dart';
import '../../core/providers/auth_provider.dart';
import '../../core/providers/marketplace_provider.dart';
import '../../core/security/input_validator.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/darb_widgets.dart';
import '../profile/kyc_verification_screen.dart';
import '../requests/request_detail_screen.dart';

class DepartmentFeedScreen extends StatefulWidget {
  const DepartmentFeedScreen({super.key});

  @override
  State<DepartmentFeedScreen> createState() => _DepartmentFeedScreenState();
}

class _DepartmentFeedScreenState extends State<DepartmentFeedScreen> {
  String _city = 'الكل';
  String _deliveryMode = '';
  bool _sortNearest = false;

  @override
  void initState() {
    super.initState();
    Future.microtask(() {
      if (!mounted) return;
      final mp = context.read<MarketplaceProvider>();
      mp.loadLocations();
      mp.loadDepartmentFeed();
    });
  }

  void _refresh() {
    context.read<MarketplaceProvider>().loadDepartmentFeed(
          city: _city,
          deliveryMode: _deliveryMode,
          sortNearest: _sortNearest,
        );
  }

  void _showApplyDialog(ServiceRequestModel req, LocaleProvider l10n) {
    final formKey = GlobalKey<FormState>();
    final priceCtrl = TextEditingController(text: req.budget > 0 ? req.budget.toInt().toString() : '20');
    final durationCtrl = TextEditingController(text: l10n.tr('خلال يومين', 'Within 2 days'));
    final msgCtrl = TextEditingController();

    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(l10n.tr('تقديم عرض على الطلب', 'Apply with Your Offer')),
        content: Form(
          key: formKey,
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(req.title, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13)),
                const SizedBox(height: 12),
                TextFormField(
                  controller: priceCtrl,
                  keyboardType: TextInputType.number,
                  decoration: InputDecoration(
                    labelText: l10n.tr('السعر المقترح (${req.currency})', 'Proposed Price (${req.currency})'),
                  ),
                ),
                const SizedBox(height: 10),
                TextFormField(
                  controller: durationCtrl,
                  validator: (v) => InputValidator.validateRequired(v, l10n.tr('المدة', 'Duration')),
                  decoration: InputDecoration(labelText: l10n.tr('الوقت / مدة التنفيذ', 'Estimated Time')),
                ),
                const SizedBox(height: 10),
                TextFormField(
                  controller: msgCtrl,
                  maxLines: 3,
                  validator: (v) => InputValidator.validateRequired(v, l10n.tr('الرسالة', 'Message')),
                  decoration: InputDecoration(labelText: l10n.tr('رسالتك وخطة العمل', 'Your message & plan')),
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
              final mp = context.read<MarketplaceProvider>();
              final ok = await mp.submitOffer(
                requestId: req.id,
                price: double.tryParse(priceCtrl.text.trim()) ?? 0,
                currency: req.currency,
                durationLabel: durationCtrl.text.trim(),
                message: msgCtrl.text.trim(),
              );
              if (!ctx.mounted) return;
              Navigator.pop(ctx);
              messenger.showSnackBar(
                SnackBar(content: Text(ok ? l10n.tr('تم إرسال عرضك لصاحب الطلب!', 'Offer sent!') : (mp.errorMessage ?? 'Error'))),
              );
            },
            child: Text(l10n.tr('إرسال العرض', 'Submit Offer')),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final user = context.watch<AuthProvider>().user;
    final mp = context.watch<MarketplaceProvider>();
    final l10n = context.watch<LocaleProvider>();
    final theme = Theme.of(context);
    final secondaryColor = theme.colorScheme.onSurfaceVariant;
    final cities = mp.governorates.isNotEmpty
        ? ['الكل', ...mp.governorates.map((g) => g.city.isNotEmpty ? g.city : g.nameAr).toSet()]
        : AppTheme.yemenCities;
    final safeCity = cities.contains(_city) ? _city : 'الكل';

    return Column(
      children: [
        Container(
          color: theme.colorScheme.surface,
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
          child: Column(
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      l10n.tr('طلبات العملاء في تخصصاتك', 'Client Requests in Your Departments'),
                      style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
                    ),
                  ),
                  DropdownButton<String>(
                    value: safeCity,
                    underline: const SizedBox.shrink(),
                    items: cities.map((c) => DropdownMenuItem(value: c, child: Text(c))).toList(),
                    onChanged: (v) {
                      if (v != null) {
                        setState(() => _city = v);
                        _refresh();
                      }
                    },
                  ),
                  IconButton(
                    tooltip: 'GPS',
                    icon: Icon(_sortNearest ? Icons.near_me : Icons.near_me_outlined,
                        color: _sortNearest ? theme.colorScheme.primary : null),
                    onPressed: () async {
                      if (!_sortNearest && mp.currentLat == null) {
                        await mp.detectGpsLocation();
                      }
                      setState(() => _sortNearest = !_sortNearest && mp.currentLat != null);
                      _refresh();
                    },
                  ),
                ],
              ),
              const SizedBox(height: 4),
              Row(
                children: [
                  ChoiceChip(
                    label: Text(l10n.tr('الكل', 'All'), style: const TextStyle(fontSize: 11)),
                    selected: _deliveryMode == '',
                    onSelected: (_) {
                      setState(() => _deliveryMode = '');
                      _refresh();
                    },
                  ),
                  const SizedBox(width: 6),
                  ChoiceChip(
                    label: Text(l10n.tr('حضوري', 'On-site'), style: const TextStyle(fontSize: 11)),
                    selected: _deliveryMode == 'onsite',
                    onSelected: (_) {
                      setState(() => _deliveryMode = 'onsite');
                      _refresh();
                    },
                  ),
                  const SizedBox(width: 6),
                  ChoiceChip(
                    label: Text(l10n.tr('عن بُعد', 'Remote'), style: const TextStyle(fontSize: 11)),
                    selected: _deliveryMode == 'remote',
                    onSelected: (_) {
                      setState(() => _deliveryMode = 'remote');
                      _refresh();
                    },
                  ),
                ],
              ),
            ],
          ),
        ),
        Expanded(
          child: RefreshIndicator(
            onRefresh: () async => _refresh(),
            child: user != null && user.kycStatus != 'approved'
                ? ListView(
                    padding: const EdgeInsets.all(20),
                    children: [
                      DarbCard(
                        child: Column(
                          children: [
                            const Icon(Icons.hourglass_top, size: 42, color: AppTheme.darbGold),
                            const SizedBox(height: 10),
                            Text(
                              user.kycStatus == 'rejected'
                                  ? l10n.tr('تم رفض طلب الانضمام كمقدم خدمة', 'Provider Onboarding Rejected')
                                  : l10n.tr('حسابك كمقدم خدمة بانتظار المراجعة الإدارية', 'Provider Onboarding Pending Admin Approval'),
                              textAlign: TextAlign.center,
                              style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
                            ),
                            const SizedBox(height: 6),
                            Text(
                              l10n.tr(
                                'يجب اعتماد وثائقك وتخصصك من الإدارة قبل استقبال طلبات العملاء وتقديم العروض. يمكنك التصفح ومراجعة بياناتك الآن.',
                                'Admin must verify and approve your documents and specialty before you can accept requests or send offers.',
                              ),
                              textAlign: TextAlign.center,
                              style: TextStyle(fontSize: 12, color: secondaryColor),
                            ),
                            const SizedBox(height: 14),
                            FilledButton.icon(
                              onPressed: () {
                                Navigator.of(context).push(
                                  MaterialPageRoute(builder: (_) => const KycVerificationScreen()),
                                );
                              },
                              icon: const Icon(Icons.badge_outlined),
                              label: Text(l10n.tr('مراجعة / إرسال بيانات الانضمام', 'Review / Submit Onboarding')),
                            ),
                          ],
                        ),
                      ),
                    ],
                  )
                : mp.errorMessage != null && mp.departmentFeed.isEmpty
                ? ListView(
                    padding: const EdgeInsets.all(24),
                    children: [
                      DarbErrorState(
                        message: mp.errorMessage!,
                        retryLabel: l10n.tr('تحديث', 'Retry'),
                        onRetry: _refresh,
                      ),
                    ],
                  )
                : mp.departmentFeed.isEmpty
                    ? ListView(
                        children: [
                          const SizedBox(height: 60),
                          DarbEmptyState(
                            icon: Icons.campaign_outlined,
                            title: l10n.tr(
                              'لا توجد طلبات جديدة في تخصصاتك حالياً.',
                              'No open requests in your departments right now.',
                            ),
                          ),
                        ],
                      )
                    : ListView.builder(
                        padding: const EdgeInsets.all(16),
                        itemCount: mp.departmentFeed.length,
                        itemBuilder: (context, idx) {
                          final r = mp.departmentFeed[idx];
                          return DarbCard(
                            onTap: () => Navigator.of(context).push(
                              MaterialPageRoute(builder: (_) => RequestDetailScreen(requestId: r.id)),
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  children: [
                                    DarbStatusChip(
                                      label: l10n.isArabic ? r.categoryName : r.categoryNameEn,
                                      color: AppTheme.yemeniGreen,
                                    ),
                                    const SizedBox(width: 6),
                                    DarbStatusChip(
                                      label: r.deliveryMode == 'remote'
                                          ? l10n.tr('عن بُعد', 'Remote')
                                          : l10n.tr('حضوري', 'On-site'),
                                      color: r.deliveryMode == 'remote' ? Colors.indigo : Colors.teal,
                                    ),
                                    const Spacer(),
                                    if (r.budget > 0)
                                      Text(
                                        '${r.budget.toInt()} ${r.currency}',
                                        style: TextStyle(fontWeight: FontWeight.w800, color: theme.colorScheme.primary),
                                      ),
                                  ],
                                ),
                                const SizedBox(height: 8),
                                Text(r.title, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15)),
                                const SizedBox(height: 4),
                                Text(r.details, maxLines: 2, overflow: TextOverflow.ellipsis, style: TextStyle(color: secondaryColor)),
                                const SizedBox(height: 8),
                                Row(
                                  children: [
                                    Expanded(
                                      child: Row(
                                        children: [
                                          Icon(Icons.location_on_outlined, size: 14, color: secondaryColor),
                                          const SizedBox(width: 3),
                                          Expanded(
                                            child: Text(
                                              '${r.city}${r.distanceKm != null ? ' (${r.distanceKm} كم)' : ''} • ${r.preferredDate}',
                                              style: TextStyle(fontSize: 11.5, color: secondaryColor),
                                              maxLines: 1,
                                              overflow: TextOverflow.ellipsis,
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                    FilledButton.icon(
                                      onPressed: () => _showApplyDialog(r, l10n),
                                      icon: const Icon(Icons.send, size: 16),
                                      label: Text(l10n.tr('قدّم عرضك', 'Apply')),
                                    ),
                                  ],
                                ),
                              ],
                            ),
                          );
                        },
                      ),
          ),
        ),
      ],
    );
  }
}

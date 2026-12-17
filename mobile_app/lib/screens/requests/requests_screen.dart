import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../core/l10n/app_strings.dart';
import '../../core/models/models.dart';
import '../../core/providers/auth_provider.dart';
import '../../core/providers/marketplace_provider.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/darb_widgets.dart';
import 'create_request_sheet.dart';
import 'request_detail_screen.dart';

class RequestsScreen extends StatefulWidget {
  const RequestsScreen({super.key});

  @override
  State<RequestsScreen> createState() => _RequestsScreenState();
}

class _RequestsScreenState extends State<RequestsScreen> {
  String _roleFilter = 'all';

  @override
  void initState() {
    super.initState();
    Future.microtask(() {
      if (mounted) context.read<MarketplaceProvider>().loadMyRequests();
    });
  }

  (String, Color) _statusBadge(String status, LocaleProvider l10n) {
    switch (status) {
      case 'open':
        return (l10n.tr('بانتظار العروض', 'Open'), AppTheme.darbGold);
      case 'accepted':
        return (l10n.tr('مقبول', 'Accepted'), AppTheme.yemeniGreen);
      case 'in_progress':
        return (l10n.tr('قيد التنفيذ', 'In Progress'), Colors.teal);
      case 'submitted':
        return (l10n.tr('بانتظار تأكيد العميل', 'Submitted'), Colors.indigo);
      case 'completed':
        return (l10n.tr('مكتمل', 'Completed'), AppTheme.successColor);
      case 'cancelled':
        return (l10n.tr('ملغي', 'Cancelled'), AppTheme.errorColor);
      default:
        return (status, Colors.grey);
    }
  }

  @override
  Widget build(BuildContext context) {
    final mp = context.watch<MarketplaceProvider>();
    final auth = context.watch<AuthProvider>();
    final l10n = context.watch<LocaleProvider>();
    final myId = auth.user?.id;

    final List<ServiceRequestModel> items = mp.myRequests.where((r) {
      if (_roleFilter == 'requester') return r.requesterId == myId;
      if (_roleFilter == 'provider') return r.assignedProviderId == myId;
      return true;
    }).toList();

    return Scaffold(
      body: Column(
        children: [
          if (auth.user?.isProvider == true)
            SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.fromLTRB(16, 10, 16, 4),
              child: Row(
                children: [
                  ChoiceChip(
                    showCheckmark: false,
                    label: Text(l10n.tr('الكل', 'All')),
                    selected: _roleFilter == 'all',
                    onSelected: (_) => setState(() => _roleFilter = 'all'),
                  ),
                  const SizedBox(width: 8),
                  ChoiceChip(
                    showCheckmark: false,
                    label: Text(l10n.tr('طلباتي', 'My Requests')),
                    selected: _roleFilter == 'requester',
                    onSelected: (_) => setState(() => _roleFilter = 'requester'),
                  ),
                  const SizedBox(width: 8),
                  ChoiceChip(
                    showCheckmark: false,
                    label: Text(l10n.tr('تنفيذي كمزود', 'My Bookings')),
                    selected: _roleFilter == 'provider',
                    onSelected: (_) => setState(() => _roleFilter = 'provider'),
                  ),
                ],
              ),
            ),
          Expanded(
            child: RefreshIndicator(
              onRefresh: mp.loadMyRequests,
              child: mp.isLoading && mp.myRequests.isEmpty
                  ? ListView.builder(
                      padding: const EdgeInsets.all(16),
                      itemCount: 4,
                      itemBuilder: (_, __) => const DarbSkeletonCard(),
                    )
                  : mp.requestsLoadError != null && mp.myRequests.isEmpty
                      ? DarbErrorState(
                          message: mp.requestsLoadError!,
                          retryLabel: l10n.tr('إعادة المحاولة', 'Retry'),
                          onRetry: mp.loadMyRequests,
                        )
                      : items.isEmpty
                          ? DarbEmptyState(
                              icon: Icons.assignment_outlined,
                              title: l10n.tr(
                                'لا توجد طلبات أو حجوزات حالياً.',
                                'No requests or bookings yet.',
                              ),
                              actionLabel: l10n.tr('إنشاء طلب جديد', 'New Request'),
                              onAction: () => showCreateRequestSheet(context),
                            )
                          : ListView.builder(
                              padding: const EdgeInsets.fromLTRB(16, 10, 16, 84),
                              itemCount: items.length,
                              itemBuilder: (context, idx) {
                                final r = items[idx];
                                final badge = _statusBadge(r.status, l10n);
                                final isIncomingJob = r.assignedProviderId == myId;
                                final placeLabel = r.deliveryMode == 'remote'
                                    ? l10n.tr('عن بُعد (أونلاين)', 'Remote (Online)')
                                    : (r.governorate.isNotEmpty ? r.governorate : r.city);
                                return DarbCard(
                                  onTap: () => Navigator.of(context).push(
                                    MaterialPageRoute(builder: (_) => RequestDetailScreen(requestId: r.id)),
                                  ),
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Row(
                                        children: [
                                          Expanded(
                                            child: Text(
                                              r.title,
                                              style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15),
                                            ),
                                          ),
                                          DarbStatusChip(label: badge.$1, color: badge.$2),
                                        ],
                                      ),
                                      const SizedBox(height: 8),
                                      Text(
                                        '${l10n.isArabic ? r.categoryName : r.categoryNameEn} • $placeLabel • ${r.preferredDate}${r.bookingSlot.isNotEmpty ? ' (${r.bookingSlot})' : ''}',
                                        style: TextStyle(
                                          fontSize: 12,
                                          color: Theme.of(context).colorScheme.onSurfaceVariant,
                                        ),
                                      ),
                                      const SizedBox(height: 6),
                                      Row(
                                        children: [
                                          Text(
                                            isIncomingJob
                                                ? l10n.tr('دورك: مقدم الخدمة', 'Role: Provider')
                                                : '${r.offersCount} ${l10n.tr('عروض مقدمة', 'offers received')}',
                                            style: TextStyle(
                                              fontSize: 12,
                                              fontWeight: FontWeight.w600,
                                              color: Theme.of(context).colorScheme.primary,
                                            ),
                                          ),
                                          const Spacer(),
                                          if (r.agreedPrice > 0 || r.budget > 0)
                                            Text(
                                              '${(r.agreedPrice > 0 ? r.agreedPrice : r.budget).toInt()} ${r.currency}',
                                              style: const TextStyle(fontWeight: FontWeight.w800),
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
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => showCreateRequestSheet(context),
        icon: const Icon(Icons.add),
        label: Text(l10n.tr('طلب جديد', 'New Request')),
      ),
    );
  }
}

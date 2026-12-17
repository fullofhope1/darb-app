import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../core/l10n/app_strings.dart';
import '../../core/providers/marketplace_provider.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/darb_widgets.dart';
import '../requests/request_detail_screen.dart';

class NotificationsScreen extends StatefulWidget {
  const NotificationsScreen({super.key});

  @override
  State<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends State<NotificationsScreen> {
  @override
  void initState() {
    super.initState();
    Future.microtask(() {
      if (mounted) context.read<MarketplaceProvider>().loadNotifications();
    });
  }

  @override
  Widget build(BuildContext context) {
    final mp = context.watch<MarketplaceProvider>();
    final l10n = context.watch<LocaleProvider>();
    final secondaryColor = Theme.of(context).colorScheme.onSurfaceVariant;

    return Scaffold(
      appBar: AppBar(
        title: Text(l10n.tr('الإشعارات والتنبيهات', 'Notifications')),
      ),
      body: RefreshIndicator(
        onRefresh: mp.loadNotifications,
        child: mp.notifications.isEmpty
            ? ListView(
                children: [
                  const SizedBox(height: 60),
                  DarbEmptyState(
                    icon: Icons.notifications_none_outlined,
                    title: l10n.tr('لا توجد إشعارات حالياً.', 'No notifications right now.'),
                  ),
                ],
              )
            : ListView.builder(
                padding: const EdgeInsets.all(16),
                itemCount: mp.notifications.length,
                itemBuilder: (context, idx) {
                  final n = mp.notifications[idx];
                  return DarbCard(
                    margin: const EdgeInsets.only(bottom: 10),
                    onTap: () async {
                      if (!n.isRead) await mp.markNotificationRead(n.id);
                      if (n.referenceId != null && context.mounted) {
                        Navigator.of(context).push(
                          MaterialPageRoute(
                            builder: (_) => RequestDetailScreen(requestId: n.referenceId!),
                          ),
                        );
                      }
                    },
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        CircleAvatar(
                          radius: 20,
                          backgroundColor: n.isRead
                              ? Theme.of(context).colorScheme.surfaceContainerHighest
                              : AppTheme.yemeniGreen.withValues(alpha: 0.14),
                          child: Icon(
                            n.isRead ? Icons.notifications_none : Icons.notifications_active,
                            color: n.isRead ? secondaryColor : AppTheme.yemeniGreen,
                            size: 20,
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                n.title,
                                style: TextStyle(
                                  fontWeight: n.isRead ? FontWeight.w500 : FontWeight.w700,
                                  fontSize: 14,
                                ),
                              ),
                              const SizedBox(height: 4),
                              Text(n.body, style: TextStyle(fontSize: 12, color: secondaryColor)),
                            ],
                          ),
                        ),
                        if (n.referenceId != null)
                          Icon(Icons.chevron_right, size: 18, color: secondaryColor),
                      ],
                    ),
                  );
                },
              ),
      ),
    );
  }
}

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../core/l10n/app_strings.dart';
import '../../core/providers/marketplace_provider.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/darb_widgets.dart';
import 'chat_screen.dart';

class MessagesScreen extends StatefulWidget {
  const MessagesScreen({super.key});

  @override
  State<MessagesScreen> createState() => _MessagesScreenState();
}

class _MessagesScreenState extends State<MessagesScreen> {
  @override
  void initState() {
    super.initState();
    Future.microtask(() {
      if (mounted) context.read<MarketplaceProvider>().loadConversations();
    });
  }

  @override
  Widget build(BuildContext context) {
    final mp = context.watch<MarketplaceProvider>();
    final l10n = context.watch<LocaleProvider>();
    final secondaryColor = Theme.of(context).colorScheme.onSurfaceVariant;

    final inquiryThreads = mp.unifiedConversations.where((c) => c.contextType == 'inquiry').toList();
    final hasAny = inquiryThreads.isNotEmpty || mp.conversations.isNotEmpty;

    return RefreshIndicator(
      onRefresh: mp.loadConversations,
      child: mp.isLoading && !hasAny
          ? ListView.builder(
              padding: const EdgeInsets.all(16),
              itemCount: 4,
              itemBuilder: (_, __) => const DarbSkeletonCard(),
            )
          : !hasAny
              ? ListView(
                  children: [
                    const SizedBox(height: 40),
                    DarbEmptyState(
                      icon: Icons.chat_bubble_outline_rounded,
                      title: l10n.tr(
                        'لا توجد محادثات نشطة حالياً.\nستظهر محادثات الاستفسار وطلبات التنفيذ هنا فور البدء.',
                        'No active conversations yet.\nYour inquiry and request chats will appear here.',
                      ),
                    ),
                  ],
                )
              : ListView(
                  padding: const EdgeInsets.all(16),
                  children: [
                    if (inquiryThreads.isNotEmpty) ...[
                      Text(
                        l10n.tr('محادثات الاستفسار والتفاوض (المسار المباشر)', 'Direct Profile Inquiries'),
                        style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13),
                      ),
                      const SizedBox(height: 8),
                      ...inquiryThreads.map((uc) => DarbCard(
                            onTap: () => Navigator.of(context).push(
                              MaterialPageRoute(
                                builder: (_) => ChatScreen(
                                  conversationId: uc.id,
                                  isAgreed: uc.isAgreed,
                                  title: uc.serviceTitle ?? uc.providerName,
                                ),
                              ),
                            ),
                            child: Row(
                              children: [
                                CircleAvatar(
                                  radius: 22,
                                  backgroundColor: AppTheme.darbGold.withValues(alpha: 0.16),
                                  child: const Icon(Icons.question_answer_outlined, color: AppTheme.darbGold),
                                ),
                                const SizedBox(width: 12),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(uc.serviceTitle ?? uc.providerName,
                                          style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                                      const SizedBox(height: 3),
                                      Text(
                                        '${uc.clientName} ↔ ${uc.providerName}',
                                        style: TextStyle(fontSize: 12, color: secondaryColor),
                                      ),
                                    ],
                                  ),
                                ),
                                DarbStatusChip(label: '${uc.messageCount}', color: AppTheme.darbGold),
                              ],
                            ),
                          )),
                      const SizedBox(height: 10),
                    ],
                    if (mp.conversations.isNotEmpty) ...[
                      Text(
                        l10n.tr('محادثات الطلبات والعروض', 'Service Request Chats'),
                        style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13),
                      ),
                      const SizedBox(height: 8),
                      ...mp.conversations.map((c) => DarbCard(
                            onTap: () => Navigator.of(context).push(
                              MaterialPageRoute(
                                builder: (_) => ChatScreen(requestId: c.requestId, isAgreed: true, title: c.title),
                              ),
                            ),
                            child: Row(
                              children: [
                                CircleAvatar(
                                  radius: 22,
                                  backgroundColor: AppTheme.yemeniGreen.withValues(alpha: 0.12),
                                  child: const Icon(Icons.chat_outlined, color: AppTheme.yemeniGreen),
                                ),
                                const SizedBox(width: 12),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(c.title, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15)),
                                      const SizedBox(height: 4),
                                      Text(
                                        '${c.assignedProviderName ?? c.requesterName} • ${c.city}',
                                        style: TextStyle(fontSize: 12, color: secondaryColor),
                                      ),
                                    ],
                                  ),
                                ),
                                Column(
                                  crossAxisAlignment: CrossAxisAlignment.end,
                                  children: [
                                    DarbStatusChip(label: '${c.messageCount}', color: AppTheme.yemeniGreen),
                                    const SizedBox(height: 4),
                                    Icon(Icons.chevron_right, color: secondaryColor, size: 18),
                                  ],
                                ),
                              ],
                            ),
                          )),
                    ],
                  ],
                ),
    );
  }
}

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../core/l10n/app_strings.dart';
import '../../core/providers/auth_provider.dart';
import '../../core/providers/marketplace_provider.dart';
import '../../core/theme/app_theme.dart';
import '../notifications/notifications_screen.dart';
import '../profile/profile_security_screen.dart';
import '../provider/department_feed_screen.dart';
import '../provider/provider_studio_screen.dart';
import '../requests/messages_screen.dart';
import '../requests/requests_screen.dart';
import '../search/search_filter_screen.dart';
import '../services/services_explore_screen.dart';

class MainShell extends StatefulWidget {
  const MainShell({super.key});

  @override
  State<MainShell> createState() => _MainShellState();
}

class _MainShellState extends State<MainShell> {
  int _index = 0;
  MarketplaceProvider? _mp;

  @override
  void initState() {
    super.initState();
    Future.microtask(() {
      if (!mounted) return;
      final mp = context.read<MarketplaceProvider>();
      _mp = mp;
      mp.loadNotifications();
      mp.loadPlatformPolicy();
      mp.startRealtime();
    });
  }

  @override
  void dispose() {
    _mp?.stopRealtime();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();
    final l10n = context.watch<LocaleProvider>();
    final unreadCount = context.watch<MarketplaceProvider>().notifications.where((n) => !n.isRead).length;
    final user = auth.user;
    if (user == null) return const SizedBox.shrink();

    final isProviderMode = auth.isProviderMode;

    // 5 Fixed Navigation Tabs strictly for Clients & Providers: الرئيسية | بحث | طلباتي | المحادثات | حسابي
    final List<Widget> pages = [
      if (isProviderMode)
        const DepartmentFeedScreen()
      else
        ServicesExploreScreen(onOpenSearchTab: () => setState(() => _index = 1)),
      const SearchFilterScreen(),
      const RequestsScreen(),
      const MessagesScreen(),
      const ProfileSecurityScreen(),
    ];

    final List<NavigationDestination> destinations = [
      NavigationDestination(
        icon: Icon(isProviderMode ? Icons.campaign_outlined : Icons.home_outlined),
        selectedIcon: Icon(isProviderMode ? Icons.campaign : Icons.home),
        label: l10n.tr('الرئيسية', 'Home'),
      ),
      NavigationDestination(
        icon: const Icon(Icons.search_outlined),
        selectedIcon: const Icon(Icons.search),
        label: l10n.tr('بحث', 'Search'),
      ),
      NavigationDestination(
        icon: const Icon(Icons.assignment_outlined),
        selectedIcon: const Icon(Icons.assignment),
        label: l10n.tr('طلباتي', 'Requests'),
      ),
      NavigationDestination(
        icon: const Icon(Icons.chat_bubble_outline),
        selectedIcon: const Icon(Icons.chat_bubble),
        label: l10n.tr('المحادثات', 'Messages'),
      ),
      NavigationDestination(
        icon: const Icon(Icons.person_outline),
        selectedIcon: const Icon(Icons.person),
        label: l10n.tr('حسابي', 'Profile'),
      ),
    ];

    return Scaffold(
      appBar: AppBar(
        titleSpacing: 12,
        title: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              padding: const EdgeInsets.all(6),
              decoration: BoxDecoration(
                color: AppTheme.yemeniGreen,
                borderRadius: BorderRadius.circular(8),
              ),
              child: const Icon(Icons.route_rounded, color: Colors.white, size: 18),
            ),
            const SizedBox(width: 8),
            Text(l10n.tr('درب', 'DARB'), style: const TextStyle(fontWeight: FontWeight.w800)),
          ],
        ),
        actions: [
          if (user.isProvider) ...[
            if (isProviderMode)
              IconButton(
                visualDensity: VisualDensity.compact,
                tooltip: l10n.tr('استوديو المزود', 'Provider Studio'),
                icon: const Icon(Icons.storefront_outlined),
                onPressed: () => Navigator.of(context).push(
                  MaterialPageRoute(
                    builder: (_) => Scaffold(
                      appBar: AppBar(title: Text(l10n.tr('خدماتي واشتراكي', 'My Studio'))),
                      body: const ProviderStudioScreen(),
                    ),
                  ),
                ),
              ),
            ChoiceChip(
              showCheckmark: false,
              visualDensity: VisualDensity.compact,
              label: Text(
                isProviderMode ? l10n.tr('المزود', 'Provider') : l10n.tr('الطالب', 'Client'),
                style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
              ),
              selected: isProviderMode,
              onSelected: (v) {
                setState(() => _index = 0);
                auth.setProviderMode(v);
              },
            ),
          ],
          IconButton(
            visualDensity: VisualDensity.compact,
            tooltip: l10n.tr('المظهر', 'Theme'),
            icon: Icon(l10n.isDarkMode ? Icons.light_mode_outlined : Icons.dark_mode_outlined),
            onPressed: () => l10n.setDarkMode(!l10n.isDarkMode),
          ),
          IconButton(
            visualDensity: VisualDensity.compact,
            tooltip: l10n.tr('الإشعارات', 'Notifications'),
            icon: Badge(
              isLabelVisible: unreadCount > 0,
              label: Text('$unreadCount'),
              child: const Icon(Icons.notifications_outlined),
            ),
            onPressed: () => Navigator.of(context).push(
              MaterialPageRoute(builder: (_) => const NotificationsScreen()),
            ),
          ),
          const SizedBox(width: 4),
        ],
      ),
      body: IndexedStack(index: _index, children: pages),
      bottomNavigationBar: NavigationBar(
        height: 64,
        selectedIndex: _index,
        onDestinationSelected: (i) => setState(() => _index = i),
        destinations: destinations,
      ),
    );
  }
}

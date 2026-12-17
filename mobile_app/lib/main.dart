import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:provider/provider.dart';
import 'core/l10n/app_strings.dart';
import 'core/network/api_client.dart';
import 'core/providers/auth_provider.dart';
import 'core/providers/marketplace_provider.dart';
import 'core/security/secure_storage_service.dart';
import 'core/theme/app_theme.dart';
import 'screens/auth/verify_email_screen.dart';
import 'screens/auth/welcome_screen.dart';
import 'screens/home/main_shell.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  final storage = SecureStorageService();
  final apiClient = ApiClient(storage: storage);

  runApp(SecureMarketplaceApp(storage: storage, apiClient: apiClient));
}

class SecureMarketplaceApp extends StatelessWidget {
  final SecureStorageService storage;
  final ApiClient apiClient;

  const SecureMarketplaceApp({
    super.key,
    required this.storage,
    required this.apiClient,
  });

  @override
  Widget build(BuildContext context) {
    return MultiProvider(
      providers: [
        ChangeNotifierProvider(create: (_) => LocaleProvider()),
        ChangeNotifierProvider(
          create: (_) => AuthProvider(api: apiClient, storage: storage)..restoreSession(),
        ),
        ChangeNotifierProvider(
          create: (_) => MarketplaceProvider(api: apiClient),
        ),
      ],
      child: Consumer<LocaleProvider>(
        builder: (context, l10n, _) => MaterialApp(
          title: 'درب | DARB',
          debugShowCheckedModeBanner: false,
          locale: l10n.locale,
          supportedLocales: const [Locale('ar'), Locale('en')],
          localizationsDelegates: const [
            GlobalMaterialLocalizations.delegate,
            GlobalWidgetsLocalizations.delegate,
            GlobalCupertinoLocalizations.delegate,
          ],
          theme: AppTheme.buildTheme(isArabic: l10n.isArabic),
          darkTheme: AppTheme.buildDarkTheme(isArabic: l10n.isArabic),
          themeMode: l10n.isDarkMode ? ThemeMode.dark : ThemeMode.light,
          home: const _RootGate(),
        ),
      ),
    );
  }
}

class _RootGate extends StatelessWidget {
  const _RootGate();

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();
    if (!auth.isInitialized) {
      return const Scaffold(
        body: Center(child: CircularProgressIndicator()),
      );
    }
    if (!auth.isAuthenticated) {
      return const WelcomeScreen();
    }
    if (!(auth.user?.emailVerified ?? false)) {
      return const VerifyEmailScreen();
    }
    return const MainShell();
  }
}

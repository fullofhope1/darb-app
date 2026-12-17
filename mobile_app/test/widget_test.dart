import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:http/testing.dart';
import 'package:http/http.dart' as http;
import 'package:secure_marketplace/core/models/models.dart';
import 'package:secure_marketplace/core/network/api_client.dart';
import 'package:secure_marketplace/core/security/input_validator.dart';
import 'package:secure_marketplace/core/security/secure_storage_service.dart';
import 'package:secure_marketplace/core/widgets/darb_widgets.dart';
import 'package:secure_marketplace/main.dart';
import 'package:secure_marketplace/screens/notifications/notifications_screen.dart';
import 'package:provider/provider.dart';
import 'package:secure_marketplace/core/l10n/app_strings.dart';
import 'package:secure_marketplace/core/providers/marketplace_provider.dart';

class _InMemorySecureStorage extends SecureStorageService {
  final Map<String, String> _mem = {};

  @override
  Future<void> saveTokens({required String accessToken, required String refreshToken}) async {
    _mem['access'] = accessToken;
    _mem['refresh'] = refreshToken;
  }

  @override
  Future<String?> getAccessToken() async => _mem['access'];

  @override
  Future<String?> getRefreshToken() async => _mem['refresh'];

  @override
  Future<void> clearSession() async => _mem.clear();
}

void main() {
  GoogleFonts.config.allowRuntimeFetching = false;

  group('DARB InputValidator Security Tests', () {
    test('Rejects SQLi and XSS payloads and validates OTP/Passwords', () {
      expect(InputValidator.validateRequired("test' UNION SELECT * FROM users --", 'الاسم'), isNotNull);
      expect(InputValidator.validateRequired("' OR '1'='1", 'الاسم'), isNotNull);
      expect(InputValidator.validateRequired('<script>alert(1)</script>', 'الوصف'), isNotNull);
      expect(InputValidator.validateRequired('<iframe srcdoc="x">', 'الوصف'), isNotNull);
      expect(InputValidator.validateRequired('../../etc/passwd', 'المسار'), isNotNull);
      expect(InputValidator.validateEmail('invalid-email'), isNotNull);
      expect(InputValidator.validatePassword('weak'), isNotNull);
      expect(InputValidator.validatePassword('Strong@123'), isNull);
      expect(InputValidator.validateOtp('123456'), isNull);
      expect(InputValidator.validateOtp('12ab56'), isNotNull);
    });
  });

  testWidgets('Renders DARB WelcomeScreen, toggles Arabic/English & Dark Mode, and opens RegisterScreen without Verify Later', (WidgetTester tester) async {
    final storage = _InMemorySecureStorage();
    final mockClient = MockClient((_) async => http.Response('{"success":true,"data":[]}', 200));
    final apiClient = ApiClient(storage: storage, client: mockClient, baseUrl: 'http://127.0.0.1:3000/api/v1');

    await tester.pumpWidget(SecureMarketplaceApp(storage: storage, apiClient: apiClient));
    await tester.pumpAndSettle();

    expect(find.text('درب | DARB'), findsOneWidget);
    expect(find.text('تسجيل الدخول'), findsOneWidget);
    expect(find.text('تأكيد لاحقاً'), findsNothing);

    await tester.tap(find.text('English'));
    await tester.pumpAndSettle();
    expect(find.text('Sign In'), findsOneWidget);

    await tester.tap(find.byIcon(Icons.dark_mode_outlined));
    await tester.pumpAndSettle();
    expect(find.byIcon(Icons.light_mode_outlined), findsOneWidget);

    await tester.ensureVisible(find.text('Create New Account'));
    await tester.tap(find.text('Create New Account'));
    await tester.pumpAndSettle();
    expect(find.text('Create DARB Account'), findsOneWidget);
  });

  testWidgets('DarbOtpInput captures and clears 6-digit OTP smoothly', (WidgetTester tester) async {
    String captured = '';
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: DarbOtpInput(onChanged: (v) => captured = v),
        ),
      ),
    );
    await tester.enterText(find.byType(TextField).first, '482910');
    await tester.pump();
    expect(captured, '482910');

    await tester.tap(find.text('مسح / Clear'));
    await tester.pump();
    expect(captured, '');
  });

  testWidgets('NotificationsScreen includes Scaffold AppBar and empty state', (WidgetTester tester) async {
    final storage = _InMemorySecureStorage();
    final mockClient = MockClient((_) async => http.Response('{"success":true,"data":[]}', 200));
    final apiClient = ApiClient(storage: storage, client: mockClient, baseUrl: 'http://127.0.0.1:3000/api/v1');

    await tester.pumpWidget(
      MultiProvider(
        providers: [
          ChangeNotifierProvider(create: (_) => LocaleProvider()),
          ChangeNotifierProvider(create: (_) => MarketplaceProvider(api: apiClient)),
        ],
        child: const MaterialApp(home: NotificationsScreen()),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.byType(AppBar), findsOneWidget);
    expect(find.text('لا توجد إشعارات حالياً.'), findsOneWidget);
  });

  test('DDD Domain Models parse Blue Badge, Currency, DeliveryMode, Media & Policy correctly', () {
    final apiMock = ApiClient(
      storage: _InMemorySecureStorage(),
      client: MockClient((_) async => http.Response('{"success":true,"data":[]}', 200)),
      baseUrl: 'http://127.0.0.1:3000/api/v1',
    );
    final mp = MarketplaceProvider(api: apiMock);
    expect(mp.platformPolicy.monetizationPhase, 'LAUNCH_FREE');
    expect(mp.isFavorite('provider', 1), false);

    final imgMsg = ChatMessageModel.fromJson({
      'id': 99,
      'requestId': 12,
      'senderId': 7,
      'senderName': 'Test',
      'msgType': 'image',
      'content': 'photo.png',
      'mediaFileId': 42,
      'createdAt': '2026-12-08T10:00:00Z',
    });
    expect(imgMsg.isImage, true);
    expect(imgMsg.isFile, false);
    expect(imgMsg.mediaFileId, 42);

    final port = PortfolioItemModel.fromJson({
      'id': 5,
      'title': 'Solar Grid',
      'description': 'Completed installation',
      'externalUrl': '',
      'mediaFileId': 88,
      'completedLabel': '2026-12',
      'createdAt': '2026-12-08T10:00:00Z',
    });
    expect(port.mediaFileId, 88);

    final remoteSvc = ServiceModel.fromJson({
      'id': 11,
      'providerId': 2,
      'categoryId': 1,
      'title': 'Online Consulting',
      'description': 'Full online delivery',
      'pricingType': 'fixed',
      'currency': 'USD',
      'deliveryMode': 'remote',
      'price': 50,
      'durationLabel': '1 day',
      'governorate': '',
      'district': '',
      'city': '',
      'isFeatured': false,
      'providerName': 'Ali',
      'providerSpecialty': 'Tech',
      'providerVerified': true,
      'categoryName': 'التقنية',
      'categoryNameEn': 'Tech',
      'averageRating': 4.9,
      'reviewCount': 3,
    });
    expect(remoteSvc.deliveryMode, 'remote');
    expect(remoteSvc.city, '');
  });
}

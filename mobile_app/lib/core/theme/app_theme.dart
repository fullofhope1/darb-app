import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

class AppTheme {
  // Light tokens from DESIGN.md & UX-HANDOFF.md
  static const Color primary = Color(0xFF00522A);
  static const Color primaryContainer = Color(0xFF1B6B3E);
  static const Color yemeniGreen = Color(0xFF1B6B3E);
  static const Color primaryDark = Color(0xFF00522A);
  static const Color primaryLight = Color(0xFF8AD7A0);
  static const Color darbGold = Color(0xFFC6963D);
  static const Color secondaryLight = Color(0xFFFFC96A);

  static const Color surfaceBg = Color(0xFFFBF9F9);
  static const Color surfaceContainerLow = Color(0xFFF5F3F3);
  static const Color surfaceContainer = Color(0xFFEFEDED);
  static const Color onSurface = Color(0xFF1B1C1C);
  static const Color onSurfaceVariant = Color(0xFF404941);
  static const Color outline = Color(0xFF707A70);
  static const Color outlineVariant = Color(0xFFBFC9BE);
  static const Color errorColor = Color(0xFFBA1A1A);
  static const Color successColor = Color(0xFF2E7D32);
  static const Color warningColor = Color(0xFFF57C00);
  static const Color starColor = Color(0xFFF5A623);

  // Dark mode tokens from UX-HANDOFF.md Section 3
  static const Color darkBg = Color(0xFF121412);
  static const Color darkSurface = Color(0xFF1C1E1C);
  static const Color darkElevated = Color(0xFF242724);
  static const Color darkText = Color(0xFFF2F0F0);
  static const Color darkTextSecondary = Color(0xFFBFC9BE);

  static const List<BoxShadow> cardShadow = [
    BoxShadow(
      color: Color(0x0D000000),
      blurRadius: 12,
      offset: Offset(0, 4),
    ),
  ];

  static const List<String> yemenCities = [
    'الكل',
    'صنعاء',
    'عدن',
    'إب',
    'تعز',
    'المكلا',
    'الحديدة',
    'ذمار',
    'مأرب',
    'البيضاء',
    'حجة',
    'لحج',
    'زنجبار',
    'عتق',
    'الغيضة',
    'الضالع',
    'عمران',
    'صعدة',
    'المحويت',
    'الحزم',
    'الجبين',
    'حديبو',
    'عن بُعد',
  ];

  static Color parseHexColor(String hex, {Color fallback = yemeniGreen}) {
    final clean = hex.replaceAll('#', '');
    if (clean.length != 6) return fallback;
    final val = int.tryParse('FF$clean', radix: 16);
    return val != null ? Color(val) : fallback;
  }

  static TextTheme _textTheme(bool isArabic, Brightness brightness) {
    final base = brightness == Brightness.dark
        ? ThemeData.dark().textTheme
        : ThemeData.light().textTheme;
    return isArabic
        ? GoogleFonts.tajawalTextTheme(base)
        : GoogleFonts.interTextTheme(base);
  }

  static ThemeData buildTheme({bool isArabic = true}) {
    final textTheme = _textTheme(isArabic, Brightness.light);
    final scheme = ColorScheme.fromSeed(
      seedColor: yemeniGreen,
      primary: yemeniGreen,
      onPrimary: Colors.white,
      primaryContainer: yemeniGreen,
      secondary: darbGold,
      surface: surfaceBg,
      onSurface: onSurface,
      error: errorColor,
    );

    return ThemeData(
      useMaterial3: true,
      brightness: Brightness.light,
      colorScheme: scheme,
      scaffoldBackgroundColor: surfaceBg,
      textTheme: textTheme,
      appBarTheme: AppBarTheme(
        centerTitle: false,
        elevation: 0,
        backgroundColor: Colors.white,
        foregroundColor: onSurface,
        surfaceTintColor: Colors.transparent,
        titleTextStyle: textTheme.titleLarge?.copyWith(fontWeight: FontWeight.bold, color: onSurface),
      ),
      cardTheme: CardThemeData(
        elevation: 0,
        color: Colors.white,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(8),
          side: const BorderSide(color: outlineVariant, width: 1),
        ),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: yemeniGreen,
          foregroundColor: Colors.white,
          minimumSize: const Size(88, 52),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: yemeniGreen,
          side: const BorderSide(color: yemeniGreen),
          minimumSize: const Size(88, 48),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: Colors.white,
        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 16),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(8),
          borderSide: const BorderSide(color: outlineVariant),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(8),
          borderSide: const BorderSide(color: outlineVariant),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(8),
          borderSide: const BorderSide(color: yemeniGreen, width: 2),
        ),
      ),
      bottomSheetTheme: const BottomSheetThemeData(
        backgroundColor: Colors.white,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(16)),
        ),
      ),
      navigationBarTheme: NavigationBarThemeData(
        height: 64,
        backgroundColor: Colors.white,
        indicatorColor: yemeniGreen.withValues(alpha: 0.12),
        iconTheme: WidgetStateProperty.resolveWith((states) {
          if (states.contains(WidgetState.selected)) {
            return const IconThemeData(color: yemeniGreen);
          }
          return const IconThemeData(color: outline);
        }),
      ),
    );
  }

  static ThemeData buildDarkTheme({bool isArabic = true}) {
    final textTheme = _textTheme(isArabic, Brightness.dark);
    final scheme = ColorScheme.fromSeed(
      seedColor: primaryLight,
      brightness: Brightness.dark,
      primary: primaryLight,
      onPrimary: const Color(0xFF00210E),
      secondary: darbGold,
      surface: darkSurface,
      onSurface: darkText,
      error: const Color(0xFFFFB4AB),
    );

    return ThemeData(
      useMaterial3: true,
      brightness: Brightness.dark,
      colorScheme: scheme,
      scaffoldBackgroundColor: darkBg,
      textTheme: textTheme,
      appBarTheme: AppBarTheme(
        centerTitle: false,
        elevation: 0,
        backgroundColor: darkSurface,
        foregroundColor: darkText,
        surfaceTintColor: Colors.transparent,
        titleTextStyle: textTheme.titleLarge?.copyWith(fontWeight: FontWeight.bold, color: darkText),
      ),
      cardTheme: CardThemeData(
        elevation: 0,
        color: darkSurface,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(8),
          side: BorderSide(color: Colors.white.withValues(alpha: 0.1)),
        ),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: yemeniGreen,
          foregroundColor: Colors.white,
          minimumSize: const Size(88, 52),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: primaryLight,
          side: const BorderSide(color: primaryLight),
          minimumSize: const Size(88, 48),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: darkElevated,
        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 16),
        border: OutlineInputBorder(borderRadius: BorderRadius.circular(8)),
      ),
      bottomSheetTheme: const BottomSheetThemeData(
        backgroundColor: darkSurface,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(16)),
        ),
      ),
      navigationBarTheme: NavigationBarThemeData(
        height: 64,
        backgroundColor: darkSurface,
        indicatorColor: primaryLight.withValues(alpha: 0.16),
      ),
    );
  }
}

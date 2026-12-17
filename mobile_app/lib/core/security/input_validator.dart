/// Client-side Input Validation helpers (Section 3.4.7).
class InputValidator {
  static final RegExp _emailRegex = RegExp(r'^[\w\.-]+@[\w\.-]+\.\w{2,}$');
  static final RegExp _dangerousPattern = RegExp(
    r"(<\s*(script|iframe|svg|object)\b|javascript\s*:|data\s*:\s*text/html|srcdoc\s*=|on(error|load|click|mouseover)\s*=|\bunion\s+(all\s+)?select\b|\bdrop\s+table\b|\bwaitfor\s+delay\b|\bsleep\s*\(|'\s*or\s*'?\d+'?\s*=\s*'?\d+|;\s*--|\.\.[/\\])",
    caseSensitive: false,
  );

  static String? validateRequired(String? value, String fieldLabel) {
    if (value == null || value.trim().isEmpty) {
      return 'حقل $fieldLabel مطلوب.';
    }
    if (_dangerousPattern.hasMatch(value)) {
      return 'يحتوي $fieldLabel على محارف غير مسموح بها.';
    }
    return null;
  }

  static String? validateEmail(String? value) {
    final reqErr = validateRequired(value, 'البريد الإلكتروني');
    if (reqErr != null) return reqErr;
    if (!_emailRegex.hasMatch(value!.trim())) {
      return 'يرجى إدخال بريد إلكتروني صحيح.';
    }
    return null;
  }

  static String? validatePassword(String? value, {bool enforceStrength = true}) {
    final reqErr = validateRequired(value, 'كلمة المرور');
    if (reqErr != null) return reqErr;
    if (!enforceStrength) return null;

    final pwd = value!;
    if (pwd.length < 8) return 'كلمة المرور يجب أن تكون 8 أحرف على الأقل.';
    if (!RegExp(r'[A-Z]').hasMatch(pwd)) return 'يجب تضمين حرف كبير واحد على الأقل.';
    if (!RegExp(r'[a-z]').hasMatch(pwd)) return 'يجب تضمين حرف صغير واحد على الأقل.';
    if (!RegExp(r'[0-9]').hasMatch(pwd)) return 'يجب تضمين رقم واحد على الأقل.';
    if (!RegExp(r'[^A-Za-z0-9]').hasMatch(pwd)) {
      return 'يجب تضمين رمز خاص واحد على الأقل (!@#\$).';
    }
    return null;
  }

  static String? validatePhone(String? value) {
    final reqErr = validateRequired(value, 'رقم الهاتف');
    if (reqErr != null) return reqErr;
    final clean = value!.trim();
    if (clean.length < 7 || clean.length > 20) {
      return 'رقم الهاتف يجب أن يكون بين 7 و20 رقماً.';
    }
    return null;
  }

  static String? validateOtp(String? value) {
    if (value == null || !RegExp(r'^\d{6}$').hasMatch(value.trim())) {
      return 'يرجى إدخال رمز مكون من 6 أرقام.';
    }
    return null;
  }
}

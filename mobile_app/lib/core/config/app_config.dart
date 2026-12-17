import 'package:flutter/foundation.dart';

class AppConfig {
  static const String _envBaseUrl = String.fromEnvironment('API_BASE_URL');
  static String? _runtimeBaseUrl;

  /// Optional SHA-1 certificate fingerprint for pinning self-signed/staging TLS certificates.
  static const String pinnedCertSha1 = String.fromEnvironment('PINNED_CERT_SHA1');

  static void setRuntimeBaseUrl(String? url) {
    final cleaned = url?.trim() ?? '';
    _runtimeBaseUrl = cleaned.isEmpty ? null : cleaned.replaceAll(RegExp(r'/+$'), '');
  }

  static String get baseUrl {
    if (_runtimeBaseUrl != null && _runtimeBaseUrl!.isNotEmpty) return _runtimeBaseUrl!;
    if (_envBaseUrl.isNotEmpty) return _envBaseUrl;
    if (!kIsWeb && defaultTargetPlatform == TargetPlatform.android) {
      return 'http://10.0.2.2:3000/api/v1';
    }
    return 'http://127.0.0.1:3000/api/v1';
  }
}

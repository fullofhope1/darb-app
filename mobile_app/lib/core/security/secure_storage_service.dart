import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Secure Storage wrapper (Section 3.4.5 & OWASP MASVS-STORAGE).
/// Stores JWT tokens in platform Keystore/Keychain instead of plain SharedPreferences.
class SecureStorageService {
  static const _accessTokenKey = 'sec_mp_access_token';
  static const _refreshTokenKey = 'sec_mp_refresh_token';

  final FlutterSecureStorage _storage;

  SecureStorageService({FlutterSecureStorage? storage})
      : _storage = storage ?? const FlutterSecureStorage();

  Future<void> saveTokens({
    required String accessToken,
    required String refreshToken,
  }) async {
    await _storage.write(key: _accessTokenKey, value: accessToken);
    await _storage.write(key: _refreshTokenKey, value: refreshToken);
  }

  Future<String?> getAccessToken() => _storage.read(key: _accessTokenKey);

  Future<String?> getRefreshToken() => _storage.read(key: _refreshTokenKey);

  Future<void> clearSession() async {
    await _storage.delete(key: _accessTokenKey);
    await _storage.delete(key: _refreshTokenKey);
  }
}

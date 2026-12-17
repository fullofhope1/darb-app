import 'package:flutter/foundation.dart';
import '../models/models.dart';
import '../network/api_client.dart';
import '../security/secure_storage_service.dart';

class AuthProvider extends ChangeNotifier {
  final ApiClient _api;
  final SecureStorageService _storage;

  UserModel? _user;
  bool _isLoading = false;
  bool _isInitialized = false;
  bool _isProviderMode = false;
  String? _pendingMfaToken;
  String? _errorMessage;
  Map<String, dynamic>? _lastOtpDelivery;

  AuthProvider({required ApiClient api, required SecureStorageService storage})
      : _api = api,
        _storage = storage;

  UserModel? get user => _user;
  bool get isAuthenticated => _user != null;
  bool get isLoading => _isLoading;
  bool get isInitialized => _isInitialized;
  bool get isProviderMode => _isProviderMode && (_user?.isProvider ?? false);
  bool get isMfaPending => _pendingMfaToken != null;
  String? get errorMessage => _errorMessage;
  Map<String, dynamic>? get lastOtpDelivery => _lastOtpDelivery;

  void setProviderMode(bool value) {
    if (value && !(_user?.isProvider ?? false)) return;
    _isProviderMode = value;
    notifyListeners();
  }

  Future<void> restoreSession() async {
    try {
      final token = await _storage.getAccessToken();
      if (token != null && token.isNotEmpty) {
        final res = await _api.get('/auth/me');
        _user = UserModel.fromJson(res['data'] as Map<String, dynamic>);
        _isProviderMode = _user?.isProvider ?? false;
      }
    } catch (_) {
      await _storage.clearSession();
      _user = null;
    } finally {
      _isInitialized = true;
      notifyListeners();
    }
  }

  Future<bool> register({
    required String fullName,
    required String email,
    required String phone,
    required String password,
    bool enableProvider = false,
    List<int> categoryIds = const [],
    String specialty = '',
    String governorate = 'صنعاء',
    String district = 'السبعين',
    String city = 'صنعاء',
    double? latitude,
    double? longitude,
    String preferredLang = 'ar',
    String referralCode = '',
  }) async {
    _setLoading(true);
    _errorMessage = null;
    _lastOtpDelivery = null;
    try {
      final res = await _api.post(
        '/auth/register',
        auth: false,
        body: {
          'fullName': fullName,
          'email': email,
          'phone': phone,
          'password': password,
          'enableProvider': enableProvider,
          'categoryIds': categoryIds,
          'specialty': specialty,
          'governorate': governorate,
          'district': district,
          'city': city,
          if (latitude != null) 'latitude': latitude,
          if (longitude != null) 'longitude': longitude,
          'preferredLang': preferredLang,
          if (referralCode.trim().isNotEmpty) 'referralCode': referralCode.trim().toUpperCase(),
        },
      );
      final data = res['data'] as Map<String, dynamic>;
      await _storage.saveTokens(
        accessToken: data['accessToken'] as String,
        refreshToken: data['refreshToken'] as String,
      );
      _user = UserModel.fromJson(data['user'] as Map<String, dynamic>);
      _isProviderMode = _user?.isProvider ?? false;
      _lastOtpDelivery = data['emailOtpDelivery'] as Map<String, dynamic>?;
      notifyListeners();
      return true;
    } catch (e) {
      _errorMessage = e.toString();
      notifyListeners();
      return false;
    } finally {
      _setLoading(false);
    }
  }

  Future<bool> login({required String email, required String password}) async {
    _setLoading(true);
    _errorMessage = null;
    _pendingMfaToken = null;
    try {
      final res = await _api.post(
        '/auth/login',
        auth: false,
        body: {'email': email, 'password': password},
      );
      final data = res['data'] as Map<String, dynamic>;
      if (data['mfaRequired'] == true) {
        _pendingMfaToken = data['mfaTempToken'] as String;
        notifyListeners();
        return true;
      }

      await _storage.saveTokens(
        accessToken: data['accessToken'] as String,
        refreshToken: data['refreshToken'] as String,
      );
      _user = UserModel.fromJson(data['user'] as Map<String, dynamic>);
      _isProviderMode = _user?.isProvider ?? false;
      notifyListeners();
      return true;
    } catch (e) {
      _errorMessage = e.toString();
      notifyListeners();
      return false;
    } finally {
      _setLoading(false);
    }
  }

  Future<bool> verifyMfa(String code) async {
    if (_pendingMfaToken == null) return false;
    _setLoading(true);
    _errorMessage = null;
    try {
      final res = await _api.post(
        '/auth/mfa/verify',
        auth: false,
        body: {'mfaTempToken': _pendingMfaToken, 'code': code},
      );
      final data = res['data'] as Map<String, dynamic>;
      await _storage.saveTokens(
        accessToken: data['accessToken'] as String,
        refreshToken: data['refreshToken'] as String,
      );
      _pendingMfaToken = null;
      _user = UserModel.fromJson(data['user'] as Map<String, dynamic>);
      _isProviderMode = _user?.isProvider ?? false;
      notifyListeners();
      return true;
    } catch (e) {
      _errorMessage = e.toString();
      notifyListeners();
      return false;
    } finally {
      _setLoading(false);
    }
  }

  void cancelMfaChallenge() {
    _pendingMfaToken = null;
    _errorMessage = null;
    notifyListeners();
  }

  Future<Map<String, dynamic>?> setupMfa() async {
    try {
      final res = await _api.post('/auth/mfa/setup');
      return res['data'] as Map<String, dynamic>;
    } catch (e) {
      _errorMessage = e.toString();
      notifyListeners();
      return null;
    }
  }

  Future<bool> enableMfa(String code) async {
    try {
      await _api.post('/auth/mfa/enable', body: {'code': code});
      await refreshProfile();
      return true;
    } catch (e) {
      _errorMessage = e.toString();
      notifyListeners();
      return false;
    }
  }

  Future<bool> disableMfa() async {
    try {
      await _api.post('/auth/mfa/disable');
      await refreshProfile();
      return true;
    } catch (e) {
      _errorMessage = e.toString();
      notifyListeners();
      return false;
    }
  }

  Future<Map<String, dynamic>?> sendOtp(String channel) async {
    try {
      final res = await _api.post('/auth/otp/send', body: {'channel': channel});
      return res['data'] as Map<String, dynamic>?;
    } catch (e) {
      _errorMessage = e.toString();
      notifyListeners();
      return null;
    }
  }

  Future<bool> verifyOtp(String channel, String code) async {
    try {
      await _api.post('/auth/otp/verify', body: {'channel': channel, 'code': code});
      await refreshProfile();
      return true;
    } catch (e) {
      _errorMessage = e.toString();
      notifyListeners();
      return false;
    }
  }

  Future<Map<String, dynamic>?> requestPasswordResetOtp(String email, {String channel = 'email'}) async {
    try {
      final res = await _api.post('/auth/forgot-password', auth: false, body: {
        'email': email,
        'channel': channel,
      });
      return res['data'] as Map<String, dynamic>?;
    } catch (e) {
      _errorMessage = e.toString();
      notifyListeners();
      return null;
    }
  }

  Future<bool> resetPasswordWithOtp({
    required String email,
    required String code,
    required String newPassword,
  }) async {
    try {
      await _api.post('/auth/reset-password', auth: false, body: {
        'email': email,
        'code': code,
        'newPassword': newPassword,
      });
      return true;
    } catch (e) {
      _errorMessage = e.toString();
      notifyListeners();
      return false;
    }
  }

  Future<bool> submitProviderOnboarding({
    required String specialty,
    required String bio,
    required List<int> categoryIds,
    String workMode = 'both',
    int experienceYears = 1,
    String? governorate,
    String? district,
    String? city,
    double? latitude,
    double? longitude,
    int serviceRadiusKm = 25,
    String kycDocType = '',
    String kycDocNumber = '',
    String kycNotes = '',
    int? kycDocMediaId,
  }) async {
    _setLoading(true);
    _errorMessage = null;
    try {
      final res = await _api.post('/auth/provider-onboarding', body: {
        'enableProvider': true,
        'specialty': specialty,
        'bio': bio,
        'categoryIds': categoryIds,
        'workMode': workMode,
        'experienceYears': experienceYears,
        if (governorate != null) 'governorate': governorate,
        if (district != null) 'district': district,
        if (city != null) 'city': city,
        if (latitude != null) 'latitude': latitude,
        if (longitude != null) 'longitude': longitude,
        'serviceRadiusKm': serviceRadiusKm,
        'kycDocType': kycDocType,
        'kycDocNumber': kycDocNumber,
        'kycNotes': kycNotes,
        if (kycDocMediaId != null) 'kycDocMediaId': kycDocMediaId,
      });
      _user = UserModel.fromJson(res['data'] as Map<String, dynamic>);
      _isProviderMode = true;
      notifyListeners();
      return true;
    } catch (e) {
      _errorMessage = e.toString();
      notifyListeners();
      return false;
    } finally {
      _setLoading(false);
    }
  }

  Future<void> refreshProfile() async {
    final res = await _api.get('/auth/me');
    _user = UserModel.fromJson(res['data'] as Map<String, dynamic>);
    notifyListeners();
  }

  Future<bool> updateProfile({
    String? fullName,
    String? phone,
    String? bio,
    String? specialty,
    String? governorate,
    String? district,
    String? city,
    double? latitude,
    double? longitude,
    int? serviceRadiusKm,
    String? preferredLang,
  }) async {
    _setLoading(true);
    _errorMessage = null;
    try {
      final res = await _api.put('/auth/me', body: {
        if (fullName != null) 'fullName': fullName,
        if (phone != null) 'phone': phone,
        if (bio != null) 'bio': bio,
        if (specialty != null) 'specialty': specialty,
        if (governorate != null) 'governorate': governorate,
        if (district != null) 'district': district,
        if (city != null) 'city': city,
        if (latitude != null) 'latitude': latitude,
        if (longitude != null) 'longitude': longitude,
        if (serviceRadiusKm != null) 'serviceRadiusKm': serviceRadiusKm,
        if (preferredLang != null) 'preferredLang': preferredLang,
      });
      _user = UserModel.fromJson(res['data'] as Map<String, dynamic>);
      notifyListeners();
      return true;
    } catch (e) {
      _errorMessage = e.toString();
      notifyListeners();
      return false;
    } finally {
      _setLoading(false);
    }
  }

  Future<bool> deleteAccount({required String password, String reason = ''}) async {
    _setLoading(true);
    _errorMessage = null;
    try {
      await _api.delete('/auth/me', body: {
        'password': password,
        if (reason.trim().isNotEmpty) 'reason': reason.trim(),
      });
      await _storage.clearSession();
      _user = null;
      _isProviderMode = false;
      _pendingMfaToken = null;
      notifyListeners();
      return true;
    } catch (e) {
      _errorMessage = e.toString();
      notifyListeners();
      return false;
    } finally {
      _setLoading(false);
    }
  }

  Future<void> logout() async {
    try {
      final refreshToken = await _storage.getRefreshToken();
      await _api.post('/auth/logout', body: {
        if (refreshToken != null) 'refreshToken': refreshToken,
      });
    } catch (_) {} finally {
      await _storage.clearSession();
      _user = null;
      _isProviderMode = false;
      _pendingMfaToken = null;
      notifyListeners();
    }
  }

  void clearError() {
    _errorMessage = null;
    notifyListeners();
  }

  void _setLoading(bool v) {
    _isLoading = v;
    notifyListeners();
  }
}

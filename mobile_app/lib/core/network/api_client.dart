import 'dart:convert';
import 'dart:typed_data';
import 'package:http/http.dart' as http;
import '../config/app_config.dart';
import '../security/secure_storage_service.dart';
import 'http_client_factory.dart';

class ApiException implements Exception {
  final int statusCode;
  final String message;

  ApiException(this.statusCode, this.message);

  @override
  String toString() => message;
}

/// Secure HTTP/TLS API client with automatic JWT attachment & refresh token rotation.
class ApiClient {
  final SecureStorageService _storage;
  final http.Client _client;
  final String? _fixedBaseUrl;

  ApiClient({
    required SecureStorageService storage,
    http.Client? client,
    String? baseUrl,
  })  : _storage = storage,
        _client = client ?? createPinnedHttpClient(AppConfig.pinnedCertSha1),
        _fixedBaseUrl = baseUrl;

  String get baseUrl => _fixedBaseUrl ?? AppConfig.baseUrl;

  Future<String?> getAccessToken() => _storage.getAccessToken();

  Future<Uint8List?> getBinary(String path, {bool auth = true, bool retriedAfterRefresh = false}) async {
    final uri = Uri.parse('$baseUrl$path');
    final headers = <String, String>{};
    if (auth) {
      final token = await _storage.getAccessToken();
      if (token != null && token.isNotEmpty) {
        headers['Authorization'] = 'Bearer $token';
      }
    }
    final response = await _client.get(uri, headers: headers).timeout(const Duration(seconds: 20));
    if (response.statusCode == 401 && auth && !retriedAfterRefresh) {
      final refreshed = await _tryRefreshTokens();
      if (refreshed) {
        return getBinary(path, auth: auth, retriedAfterRefresh: true);
      }
    }
    if (response.statusCode >= 200 && response.statusCode < 300) {
      return response.bodyBytes;
    }
    return null;
  }

  Future<Map<String, dynamic>> get(String path, {bool auth = true}) {
    return _send('GET', path, auth: auth);
  }

  Future<Map<String, dynamic>> post(String path, {Map<String, dynamic>? body, bool auth = true}) {
    return _send('POST', path, body: body, auth: auth);
  }

  Future<Map<String, dynamic>> put(String path, {Map<String, dynamic>? body, bool auth = true}) {
    return _send('PUT', path, body: body, auth: auth);
  }

  Future<Map<String, dynamic>> patch(String path, {Map<String, dynamic>? body, bool auth = true}) {
    return _send('PATCH', path, body: body, auth: auth);
  }

  Future<Map<String, dynamic>> delete(String path, {Map<String, dynamic>? body, bool auth = true}) {
    return _send('DELETE', path, body: body, auth: auth);
  }

  Future<Map<String, dynamic>> _send(
    String method,
    String path, {
    Map<String, dynamic>? body,
    bool auth = true,
    bool retriedAfterRefresh = false,
  }) async {
    final uri = Uri.parse('$baseUrl$path');
    final headers = <String, String>{
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    };

    if (auth) {
      final token = await _storage.getAccessToken();
      if (token != null && token.isNotEmpty) {
        headers['Authorization'] = 'Bearer $token';
      }
    }

    late http.Response response;
    const timeout = Duration(seconds: 15);
    final encodedBody = body != null ? jsonEncode(body) : null;

    switch (method) {
      case 'GET':
        response = await _client.get(uri, headers: headers).timeout(timeout);
        break;
      case 'POST':
        response = await _client.post(uri, headers: headers, body: encodedBody).timeout(timeout);
        break;
      case 'PUT':
        response = await _client.put(uri, headers: headers, body: encodedBody).timeout(timeout);
        break;
      case 'PATCH':
        response = await _client.patch(uri, headers: headers, body: encodedBody).timeout(timeout);
        break;
      case 'DELETE':
        response = await _client.delete(uri, headers: headers, body: encodedBody).timeout(timeout);
        break;
      default:
        throw ApiException(400, 'طريقة اتصال غير مدعومة.');
    }

    if (response.statusCode == 401 && auth && !retriedAfterRefresh) {
      final refreshed = await _tryRefreshTokens();
      if (refreshed) {
        return _send(method, path, body: body, auth: auth, retriedAfterRefresh: true);
      }
    }

    final decoded = _decodeBody(response.body);
    if (response.statusCode >= 200 && response.statusCode < 300) {
      return decoded;
    }

    String errorMessage = decoded['error']?.toString() ?? 'حدث خطأ أثناء الاتصال بالخادم.';
    final details = decoded['details'];
    if (details is List && details.isNotEmpty && details.first is Map) {
      final first = details.first as Map;
      final detailMsg = first['message']?.toString();
      if (detailMsg != null && detailMsg.isNotEmpty) {
        errorMessage = '$errorMessage ($detailMsg)';
      }
    }
    throw ApiException(response.statusCode, errorMessage);
  }

  Future<bool> _tryRefreshTokens() async {
    final refreshToken = await _storage.getRefreshToken();
    if (refreshToken == null || refreshToken.isEmpty) return false;

    try {
      final uri = Uri.parse('$baseUrl/auth/refresh');
      final response = await _client
          .post(
            uri,
            headers: {'Content-Type': 'application/json'},
            body: jsonEncode({'refreshToken': refreshToken}),
          )
          .timeout(const Duration(seconds: 10));

      if (response.statusCode == 200) {
        final decoded = _decodeBody(response.body);
        final data = decoded['data'] as Map<String, dynamic>?;
        if (data != null && data['accessToken'] != null && data['refreshToken'] != null) {
          await _storage.saveTokens(
            accessToken: data['accessToken'] as String,
            refreshToken: data['refreshToken'] as String,
          );
          return true;
        }
      }
    } catch (_) {
      // Ignore refresh failure and let caller clear session
    }
    await _storage.clearSession();
    return false;
  }

  Map<String, dynamic> _decodeBody(String raw) {
    if (raw.isEmpty) return {};
    try {
      final parsed = jsonDecode(raw);
      return parsed is Map<String, dynamic> ? parsed : {'data': parsed};
    } catch (_) {
      return {};
    }
  }
}

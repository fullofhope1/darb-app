import 'dart:async';
import 'dart:convert';
import 'package:web_socket_channel/web_socket_channel.dart';

/// Authenticated WebSocket client for live chat messages and notifications on `/ws`.
class RealtimeService {
  final String baseUrl;
  final Future<String?> Function() _tokenProvider;

  final StreamController<Map<String, dynamic>> _eventsController =
      StreamController<Map<String, dynamic>>.broadcast();

  WebSocketChannel? _channel;
  StreamSubscription<dynamic>? _sub;
  Timer? _reconnectTimer;
  Timer? _heartbeatTimer;
  bool _running = false;
  bool _disposed = false;

  RealtimeService({
    required this.baseUrl,
    required Future<String?> Function() tokenProvider,
  }) : _tokenProvider = tokenProvider;

  Stream<Map<String, dynamic>> get events => _eventsController.stream;
  bool get isConnected => _channel != null;

  Future<void> start() async {
    if (_disposed || _running) return;
    _running = true;
    await _connect();
  }

  void stop() {
    _running = false;
    _reconnectTimer?.cancel();
    _reconnectTimer = null;
    _heartbeatTimer?.cancel();
    _heartbeatTimer = null;
    _sub?.cancel();
    _sub = null;
    _channel?.sink.close();
    _channel = null;
  }

  void dispose() {
    _disposed = true;
    stop();
    if (!_eventsController.isClosed) {
      _eventsController.close();
    }
  }

  Uri _buildWsUri(String token) {
    final httpUri = Uri.parse(baseUrl);
    final wsScheme = httpUri.scheme == 'https' ? 'wss' : 'ws';
    return httpUri.replace(
      scheme: wsScheme,
      path: '/ws',
      queryParameters: {'token': token},
    );
  }

  Future<void> _connect() async {
    if (!_running || _disposed) return;
    try {
      final token = await _tokenProvider();
      if (token == null || token.isEmpty || !_running || _disposed) return;

      final uri = _buildWsUri(token);
      final channel = WebSocketChannel.connect(uri);
      await channel.ready;
      if (!_running || _disposed) {
        channel.sink.close();
        return;
      }

      _channel = channel;
      _heartbeatTimer?.cancel();
      _heartbeatTimer = Timer.periodic(const Duration(seconds: 25), (_) {
        try {
          _channel?.sink.add(jsonEncode({'type': 'ping'}));
        } catch (_) {}
      });

      _sub?.cancel();
      _sub = channel.stream.listen(
        (raw) {
          try {
            final decoded = jsonDecode(raw.toString());
            if (decoded is Map<String, dynamic> && !_eventsController.isClosed) {
              _eventsController.add(decoded);
            }
          } catch (_) {}
        },
        onError: (_) => _scheduleReconnect(),
        onDone: _scheduleReconnect,
        cancelOnError: true,
      );
    } catch (_) {
      _scheduleReconnect();
    }
  }

  void _scheduleReconnect() {
    _heartbeatTimer?.cancel();
    _heartbeatTimer = null;
    _channel = null;
    if (!_running || _disposed) return;
    _reconnectTimer?.cancel();
    _reconnectTimer = Timer(const Duration(seconds: 4), _connect);
  }
}

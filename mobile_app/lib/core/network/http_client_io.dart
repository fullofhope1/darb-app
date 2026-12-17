import 'dart:io';
import 'package:http/http.dart' as http;
import 'package:http/io_client.dart';

/// Builds an IO HTTP client enforcing strict SHA-1 Certificate Pinning when
/// `PINNED_CERT_SHA1` is provided (using an empty trusted root store so rogue
/// User/MITM CAs cannot bypass `badCertificateCallback`), or system CA checks otherwise.
http.Client createPinnedHttpClient(String pinnedSha1Hex) {
  final normalizedPin = pinnedSha1Hex.replaceAll(':', '').trim().toLowerCase();
  final context = normalizedPin.isNotEmpty
      ? SecurityContext(withTrustedRoots: false)
      : SecurityContext.defaultContext;
  final httpClient = HttpClient(context: context);
  if (normalizedPin.isNotEmpty) {
    httpClient.badCertificateCallback = (X509Certificate cert, String host, int port) {
      final certHex = cert.sha1.map((b) => b.toRadixString(16).padLeft(2, '0')).join();
      return certHex.toLowerCase() == normalizedPin;
    };
  }
  return IOClient(httpClient);
}

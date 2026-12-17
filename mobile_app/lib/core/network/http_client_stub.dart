import 'package:http/http.dart' as http;

http.Client createPinnedHttpClient(String pinnedSha256Hex) => http.Client();

import 'dart:convert';

import 'package:http/http.dart' as http;

import 'external_article.dart';

/// Lee noticias externas de la API propia. La app nunca llama a los medios directamente:
/// ni claves en el binario ni tráfico de los usuarios hacia los orígenes.
class ExternalNewsRepository {
  ExternalNewsRepository({required this.baseUrl, http.Client? client}) : _client = client ?? http.Client();

  final Uri baseUrl;
  final http.Client _client;

  Future<ExternalNewsPage> list({String? teamSlug, String? cursor, int limit = 20}) async {
    final uri = baseUrl.replace(
      path: '${baseUrl.path}/v1/external-news'.replaceAll('//', '/'),
      queryParameters: {
        'limit': '$limit',
        if (teamSlug != null) 'team': teamSlug,
        if (cursor != null) 'cursor': cursor,
      },
    );
    final res = await _client.get(uri).timeout(const Duration(seconds: 10));
    if (res.statusCode != 200) {
      throw ExternalNewsException(res.statusCode);
    }
    return ExternalNewsPage.fromJson(jsonDecode(utf8.decode(res.bodyBytes)) as Map<String, dynamic>);
  }

  Future<ExternalArticle> get(String id) async {
    final uri = baseUrl.replace(path: '${baseUrl.path}/v1/external-news/$id'.replaceAll('//', '/'));
    final res = await _client.get(uri).timeout(const Duration(seconds: 10));
    if (res.statusCode != 200) {
      throw ExternalNewsException(res.statusCode);
    }
    return ExternalArticle.fromJson(jsonDecode(utf8.decode(res.bodyBytes)) as Map<String, dynamic>);
  }
}

class ExternalNewsException implements Exception {
  const ExternalNewsException(this.statusCode);
  final int statusCode;
}

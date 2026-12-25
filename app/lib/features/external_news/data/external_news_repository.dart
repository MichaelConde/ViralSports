import '../../../core/api/api_client.dart';
import 'external_article.dart';

/// Lee noticias externas de la API propia. La app nunca llama a los medios directamente:
/// ni claves en el binario ni tráfico de los usuarios hacia los orígenes.
class ExternalNewsRepository {
  const ExternalNewsRepository(this._api);

  final ApiClient _api;

  Future<ExternalNewsPage> list({String? teamSlug, String? cursor, int limit = 20}) async {
    final json = await _api.getJson(
      '/external-news',
      query: {
        'limit': '$limit',
        'team': ?teamSlug,
        'cursor': ?cursor,
      },
    );
    return ExternalNewsPage.fromJson(json);
  }

  Future<ExternalArticle> get(String id) async =>
      ExternalArticle.fromJson(await _api.getJson('/external-news/$id'));

  Future<Credits> sources() async => Credits.fromJson(await _api.getJson('/sources'));
}

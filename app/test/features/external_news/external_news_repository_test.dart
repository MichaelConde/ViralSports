import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:viralsports/core/api/api_client.dart';
import 'package:viralsports/core/api/api_exception.dart';
import 'package:viralsports/core/api/token_holder.dart';
import 'package:viralsports/features/external_news/data/external_article.dart';
import 'package:viralsports/features/external_news/data/external_news_repository.dart';

import '../../helpers.dart';

/// Contrato con la API: el JSON lo generó el backend real a partir del feed inventado de sus pruebas.
/// Si la API cambia un campo, esta prueba falla aquí y no en el teléfono.
/// (Portada de `docs/historico/noticias-externas/app/test`, ahora sobre el `ApiClient` de la app.)
void main() {
  final page = File('test/fixtures/external_news_page.json').readAsStringSync();

  ExternalNewsRepository repo(MockClientHandler handler) => ExternalNewsRepository(
        ApiClient(config: testConfig(), client: MockClient(handler), tokens: TokenHolder(MemorySecureStore())),
      );

  test('lee la página de noticias externas tal como la sirve la API', () async {
    late Uri requested;
    final r = repo((req) async {
      requested = req.url;
      return http.Response.bytes(utf8.encode(page), 200, headers: {'content-type': 'application/json'});
    });

    final result = await r.list(teamSlug: 'atletico-ribera', limit: 1);

    expect(requested.origin, 'http://api.test');
    expect(requested.path, '/v1/external-news');
    expect(requested.queryParameters, {'limit': '1', 'team': 'atletico-ribera'});
    expect(result.nextCursor, isNotNull);
    final article = result.items.single;
    expect(article.contentMode, ContentMode.snippet);
    expect(article.body, isNull);
    expect(article.title, 'El Atlético Ribera gana el derbi en el último minuto');
    expect(article.attribution.text, 'Fuente: Diario Ejemplo · Ana Ruiz');
    expect(article.attribution.modificationsAllowed, isFalse);
    expect(article.originalUrl.host, 'diario-ejemplo.test');
    expect(article.publishedAt.isUtc, isTrue);
    expect(article.teams.single.slug, 'atletico-ribera');
    expect(article.hasReadableContent, isTrue);
  });

  test('el cursor de la página siguiente viaja en la consulta', () async {
    late Uri requested;
    final r = repo((req) async {
      requested = req.url;
      return jsonResponse({'items': <Object>[], 'nextCursor': null});
    });
    final result = await r.list(cursor: 'abc');
    expect(requested.queryParameters, {'limit': '20', 'cursor': 'abc'});
    expect(result.items, isEmpty);
    expect(result.nextCursor, isNull);
  });

  test('un error de la API llega como ApiException con su código y estado', () async {
    final r = repo((_) async => errorResponse(404, 'NOT_FOUND'));
    await expectLater(
      r.get('x'),
      throwsA(
        isA<ApiException>().having((e) => e.status, 'status', 404).having((e) => e.code, 'code', 'NOT_FOUND'),
      ),
    );
  });

  test('«Fuentes y créditos»: GET /v1/sources con su modo y licencia', () async {
    late Uri requested;
    final r = repo((req) async {
      requested = req.url;
      return jsonResponse({
        'items': [
          {
            'slug': 'diario-ejemplo',
            'name': 'Diario Ejemplo (ficticio)',
            'homepageUrl': 'https://diario-ejemplo.test/',
            'contentMode': 'snippet',
            'licenseName': null,
            'licenseUrl': null,
          },
          {
            'slug': 'abierto',
            'name': 'Medio Abierto (ficticio)',
            'homepageUrl': 'https://abierto.test/',
            'contentMode': 'full_text',
            'licenseName': 'CC BY 4.0',
            'licenseUrl': 'https://creativecommons.org/licenses/by/4.0/',
          },
        ],
      });
    });
    final sources = await r.sources();
    expect(requested.path, '/v1/sources');
    expect(sources.dataSources, isEmpty); // un servidor anterior no manda la lista
    expect(sources.media.map((s) => s.contentMode), [ContentMode.snippet, ContentMode.fullText]);
    expect(sources.media.last.licenseUrl!.host, 'creativecommons.org');
  });

  test('un modo de contenido desconocido se trata como solo titular (lo más restrictivo)', () {
    expect(parseContentMode('otro'), ContentMode.linkOnly);
    expect(parseContentMode(null), ContentMode.linkOnly);
    final a = ExternalArticle.fromJson(externalJson(contentMode: 'link_only', excerpt: null));
    expect(a.hasReadableContent, isFalse);
  });
}

import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:viralsports/features/external_news/data/external_article.dart';
import 'package:viralsports/features/external_news/data/external_news_repository.dart';

/// Contrato con la API: el JSON lo generó el backend real a partir del feed inventado de sus pruebas.
/// Si la API cambia un campo, esta prueba falla aquí y no en el teléfono.
void main() {
  final page = File('test/fixtures/external_news_page.json').readAsStringSync();

  test('lee la página de noticias externas tal como la sirve la API', () async {
    late Uri requested;
    final repo = ExternalNewsRepository(
      baseUrl: Uri.parse('https://api.example.test'),
      client: MockClient((req) async {
        requested = req.url;
        return http.Response.bytes(utf8.encode(page), 200, headers: {'content-type': 'application/json'});
      }),
    );

    final result = await repo.list(teamSlug: 'atletico-ribera', limit: 1);

    expect(requested.path, '/v1/external-news');
    expect(requested.queryParameters, {'limit': '1', 'team': 'atletico-ribera'});
    expect(result.nextCursor, isNotNull);
    final article = result.items.single;
    expect(article.contentMode, ContentMode.snippet);
    expect(article.body, isNull);
    expect(article.title, 'El Atlético Ribera gana el derbi en el último minuto');
    expect(article.attribution.text, 'Fuente: Diario Ejemplo · Ana Ruiz');
    expect(article.originalUrl.host, 'diario-ejemplo.test');
    expect(article.publishedAt.isUtc, isTrue);
    expect(article.teams.single.slug, 'atletico-ribera');
    expect(article.hasReadableContent, isTrue);
  });

  test('un error de la API se convierte en ExternalNewsException', () async {
    final repo = ExternalNewsRepository(
      baseUrl: Uri.parse('https://api.example.test'),
      client: MockClient((_) async => http.Response('{"error":"no_encontrado"}', 404)),
    );
    expect(() => repo.get('x'), throwsA(isA<ExternalNewsException>().having((e) => e.statusCode, 'statusCode', 404)));
  });
}

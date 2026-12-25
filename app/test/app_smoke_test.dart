import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:viralsports/app.dart';
import 'package:viralsports/core/api/token_holder.dart';
import 'package:viralsports/core/cache/cache_store.dart';
import 'package:viralsports/core/config.dart';
import 'package:viralsports/core/providers.dart';

/// Prueba de humo: la app arranca sin cuenta, en español, y pinta el inicio con la API simulada.
void main() {
  testWidgets('arranca y muestra el inicio en español sin cuenta', (tester) async {
    final client = MockClient((req) async {
      final body = switch (req.url.path) {
        '/v1/home' => {
            'followedNews': <Object>[],
            'latestNews': <Object>[],
            'followedExternal': <Object>[],
            'latestExternal': <Object>[],
            'matches': <Object>[],
          },
        _ => {
            'error': {'code': 'NOT_FOUND', 'message': 'x'},
          },
      };
      return http.Response.bytes(
        utf8.encode(jsonEncode(body)),
        req.url.path == '/v1/home' ? 200 : 404,
        headers: {'content-type': 'application/json'},
      );
    });

    await tester.pumpWidget(
      ProviderScope(
        retry: (_, _) => null,
        overrides: [
          configProvider.overrideWithValue(AppConfig(apiOrigin: Uri.parse('http://api.test'))),
          httpClientProvider.overrideWithValue(client),
          cacheStoreProvider.overrideWithValue(MemoryCacheStore()),
          tokenHolderProvider.overrideWithValue(TokenHolder(MemorySecureStore())),
        ],
        child: const ViralSportsApp(),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('ViralSports'), findsWidgets);
    expect(find.text('Inicio'), findsOneWidget);
    expect(find.text('Resultados'), findsOneWidget);
    expect(find.text('En directo ahora'), findsOneWidget);
    expect(find.text('No hay partidos en directo ni previstos para las próximas horas.'), findsOneWidget);
    expect(find.text('Elegir equipos'), findsOneWidget);
  });
}

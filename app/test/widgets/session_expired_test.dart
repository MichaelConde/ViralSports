import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:viralsports/core/cache/cache_store.dart';
import 'package:viralsports/core/widgets/banners.dart';

import '../helpers.dart';

/// Sesión guardada que el servidor ya no acepta (caducó a los `SESSION_TTL_DAYS` o la base es nueva).
///
/// Visto en el emulador (sesión 4): las rutas públicas respondían 401 `UNAUTHENTICATED` al token viejo, la app cerraba
/// la sesión, pero Inicio enseñaba la copia guardada con «Sin conexión» aunque hubiera red, hasta refrescar a mano.
void main() {
  testWidgets('Inicio con la sesión caducada en el servidor: portada nueva, sin «Sin conexión», aviso de sesión', (
    tester,
  ) async {
    final cache = MemoryCacheStore(
      entries: {
        'home:': CacheEntry(
          json: jsonEncode({
            ...emptyHome(),
            'latestNews': [newsCardJson(id: 'n-vieja', title: 'Noticia guardada de ayer')],
          }),
          savedAt: testNow.subtract(const Duration(hours: 1)),
        ),
      },
    );
    final api = FakeApi()
      ..error('GET /me', 401, 'UNAUTHENTICATED')
      ..on(
        'GET /home',
        (req) => req.headers.containsKey('Authorization')
            ? errorResponse(401, 'UNAUTHENTICATED')
            : jsonResponse({
                ...emptyHome(),
                'latestNews': [newsCardJson(id: 'n-nueva', title: 'Noticia recién publicada')],
              }),
      );

    await pumpApp(tester, api: api, user: fanUser(), cache: cache);

    expect(find.text('Noticia recién publicada'), findsOneWidget);
    expect(find.byType(OfflineBanner), findsNothing);
    expect(find.text(es.sessionExpired), findsOneWidget);
  });
}

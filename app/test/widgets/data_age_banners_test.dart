import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:viralsports/core/cache/cache_store.dart';
import 'package:viralsports/core/widgets/banners.dart';

import '../helpers.dart';

/// Aviso de dato viejo (RF-10) y de copia sin conexión (RNF-06) en ficha de equipo y partido.
/// Nunca una pantalla vacía: se muestra el último dato con su aviso.
void main() {
  group('ficha de equipo', () {
    testWidgets('un marcador viejo se muestra con el aviso de dato viejo', (tester) async {
      final api = FakeApi()
        ..json('GET /teams/atletico-ribera', teamDetailJson(live: [matchJson(stale: true)]));
      await pumpApp(tester, api: api, location: '/equipo/atletico-ribera');

      expect(find.byType(StaleBanner), findsOneWidget);
      expect(find.text(es.matchStaleWarning), findsOneWidget);
      expect(find.text('Atlético Ribera'), findsWidgets);
      expect(find.byType(OfflineBanner), findsNothing);
    });

    testWidgets('sin red se ve la última ficha guardada con «Sin conexión · datos de hace X»', (tester) async {
      final cache = MemoryCacheStore(
        entries: {
          'team:atletico-ribera': CacheEntry(
            json: jsonEncode(teamDetailJson(news: [newsCardJson()])),
            savedAt: testNow.subtract(const Duration(minutes: 5)),
          ),
        },
      );
      final api = FakeApi()..offline('GET /teams/atletico-ribera');
      await pumpApp(tester, api: api, cache: cache, location: '/equipo/atletico-ribera');

      expect(find.text('Sin conexión · datos de hace 5 min'), findsOneWidget);
      expect(find.text('El Ribera prepara el derbi con la plantilla al completo'), findsOneWidget);
      expect(find.byType(StaleBanner), findsNothing);
    });

    testWidgets('sin red y sin copia: error en español con «Reintentar»', (tester) async {
      final api = FakeApi()..offline('GET /teams/atletico-ribera');
      await pumpApp(tester, api: api, location: '/equipo/atletico-ribera');

      expect(find.text(es.errorNetwork), findsOneWidget);
      expect(find.text('Reintentar'), findsOneWidget);

      api.json('GET /teams/atletico-ribera', teamDetailJson());
      await tester.tap(find.text('Reintentar'));
      await tester.pumpAndSettle();
      expect(find.text(es.errorNetwork), findsNothing);
      expect(find.text('Foro del equipo'), findsOneWidget);
    });

    testWidgets('con datos frescos no hay ningún aviso', (tester) async {
      final api = FakeApi()..json('GET /teams/atletico-ribera', teamDetailJson(live: [matchJson()]));
      await pumpApp(tester, api: api, location: '/equipo/atletico-ribera');
      expect(find.byType(StaleBanner), findsNothing);
      expect(find.byType(OfflineBanner), findsNothing);
    });
  });

  group('pantalla de partido', () {
    testWidgets('el servidor marca el dato como viejo: aviso y último marcador', (tester) async {
      final sse = FakeSse()..snapshot = matchJson(stale: true, score1: 2, score2: 1);
      await pumpApp(tester, api: FakeApi(), sse: sse, location: '/partido/m-derbi');

      expect(find.byType(StaleBanner), findsOneWidget);
      expect(find.text('2 - 1'), findsOneWidget);
    });

    testWidgets('sin red se ve el último marcador guardado con el aviso de copia', (tester) async {
      final cache = MemoryCacheStore(
        entries: {
          'match:m-derbi': CacheEntry(
            json: jsonEncode(matchJson(score1: 1, score2: 1, updatedAt: testNow.subtract(const Duration(minutes: 10)))),
            savedAt: testNow.subtract(const Duration(minutes: 10)),
          ),
        },
      );
      final sse = FakeSse()..offline = true;
      final api = FakeApi()..offline('GET /matches/m-derbi');
      await pumpApp(tester, api: api, sse: sse, cache: cache, location: '/partido/m-derbi');

      expect(find.text('Sin conexión · datos de hace 10 min'), findsOneWidget);
      expect(find.text('1 - 1'), findsOneWidget);
      expect(find.text('Reconectando…'), findsOneWidget);
    });
  });
}

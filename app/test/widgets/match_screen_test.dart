import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:viralsports/core/router.dart';

import '../helpers.dart';

/// Pantalla de partido (RF-08, RF-09, RF-11, RNF-07).
void main() {
  testWidgets('el marcador cambia en cuanto llega un evento «score»', (tester) async {
    final sse = FakeSse()..snapshot = matchJson(score1: 1, score2: 0);
    await pumpApp(tester, api: FakeApi(), sse: sse, location: '/partido/m-derbi');

    expect(find.text('1 - 0'), findsOneWidget);
    expect(find.text('Actualización en directo'), findsOneWidget);
    expect(find.text('En directo · Min. 58'), findsOneWidget);
    expect(find.text('Marcador cargado a mano por el editor'), findsOneWidget);

    sse.send('score', matchJson(score1: 2, score2: 0, detail: const {'kind': 'manual', 'minute': 61, 'period': null}));
    await tester.pumpAndSettle();
    expect(find.text('2 - 0'), findsOneWidget);
    expect(find.text('En directo · Min. 61'), findsOneWidget);
  });

  testWidgets('un marcador automático dice de dónde sale y enlaza a su origen', (tester) async {
    final opened = <Uri>[];
    final sse = FakeSse()
      ..snapshot = {
        ...matchJson(source: 'provider', hasProvider: true, detail: null),
        'dataSource': {
          'id': 'openligadb',
          'name': 'OpenLigaDB',
          'text': 'Datos de OpenLigaDB (www.openligadb.de), con licencia ODbL 1.0',
          'url': 'https://www.openligadb.de',
          'licenseName': 'ODbL 1.0',
          'licenseUrl': 'https://opendatacommons.org/licenses/odbl/1-0/',
        },
      };
    await pumpApp(
      tester,
      api: FakeApi(),
      sse: sse,
      location: '/partido/m-derbi',
      openUrl: (u) async {
        opened.add(u);
        return true;
      },
    );
    await tester.tap(find.text('Datos de OpenLigaDB (www.openligadb.de), con licencia ODbL 1.0'));
    await tester.pumpAndSettle();
    expect(opened, [Uri.parse('https://www.openligadb.de')]);
  });

  testWidgets('el marcador se anuncia entero al lector de pantalla', (tester) async {
    final handle = tester.ensureSemantics();
    final sse = FakeSse()..snapshot = matchJson();
    await pumpApp(tester, api: FakeApi(), sse: sse, location: '/partido/m-derbi');
    expect(find.bySemanticsLabel('Atlético Ribera 1, Montaña CF 0. En directo, Min. 58'), findsOneWidget);
    handle.dispose();
  });

  testWidgets('en segundo plano cierra el canal y al volver lo reabre (RNF-07)', (tester) async {
    final sse = FakeSse()..snapshot = matchJson();
    await pumpApp(tester, api: FakeApi(), sse: sse, location: '/partido/m-derbi');
    expect(sse.openCount, 1);

    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.hidden);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
    await tester.pumpAndSettle();
    expect(sse.openCount, 0);

    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.hidden);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await tester.pumpAndSettle();
    expect(sse.openCount, 1);
    expect(sse.connections, hasLength(2));
  });

  testWidgets('salir de la pantalla cierra el canal: ninguna conexión fuera del partido', (tester) async {
    final sse = FakeSse()..snapshot = matchJson();
    final container = await pumpApp(tester, api: FakeApi(), sse: sse, location: '/');
    await tester.pumpAndSettle();
    expect(sse.connections, isEmpty);

    // Desde el inicio se abre el partido y se vuelve atrás.
    final router = container.read(routerProvider);
    unawaited(router.push('/partido/m-derbi'));
    await tester.pumpAndSettle();
    expect(sse.openCount, 1);

    router.pop();
    await tester.pumpAndSettle();
    expect(sse.openCount, 0);
  });

  testWidgets('si se corta, avisa «Reconectando…» y reintenta tras 1 s', (tester) async {
    final sse = FakeSse()..snapshot = matchJson();
    await pumpApp(tester, api: FakeApi(), sse: sse, location: '/partido/m-derbi');

    await sse.dropLast();
    await tester.pump();
    await tester.pump();
    expect(find.text('Reconectando…'), findsOneWidget);
    // El último marcador sigue en pantalla.
    expect(find.text('1 - 0'), findsOneWidget);
    expect(sse.connections, hasLength(1));

    await tester.pump(const Duration(seconds: 1));
    await tester.pumpAndSettle();
    expect(sse.connections, hasLength(2));
    expect(find.text('Actualización en directo'), findsOneWidget);
  });

  group('corregir marcador (RF-11)', () {
    testWidgets('el editor de uno de los equipos ve el botón y guarda con PUT', (tester) async {
      final sse = FakeSse()..snapshot = matchJson();
      final api = FakeApi()
        ..on('PUT /matches/m-derbi/score', (_) => jsonResponse(matchJson(score1: 2, score2: 0)));
      await pumpApp(tester, api: api, sse: sse, user: riberaEditor(), location: '/partido/m-derbi');

      await tester.tap(find.text('Corregir marcador'));
      await tester.pumpAndSettle();
      await tester.enterText(find.widgetWithText(TextFormField, 'Tanteo de Ribera'), '2');
      await tester.tap(find.text('Guardar'));
      await tester.pumpAndSettle();

      expect(api.lastBody('PUT /matches/m-derbi/score'), containsPair('score1', 2));
      expect(find.text('Marcador actualizado'), findsOneWidget);
      expect(find.text('2 - 0'), findsOneWidget);
    });

    testWidgets('el editor de OTRO equipo no puede corregirlo', (tester) async {
      final sse = FakeSse()..snapshot = matchJson();
      await pumpApp(tester, api: FakeApi(), sse: sse, user: halconesEditor(), location: '/partido/m-derbi');
      expect(find.text('Corregir marcador'), findsNothing);
    });

    testWidgets('un aficionado o un visitante tampoco', (tester) async {
      final sse = FakeSse()..snapshot = matchJson();
      await pumpApp(tester, api: FakeApi(), sse: sse, user: fanUser(), location: '/partido/m-derbi');
      expect(find.text('Corregir marcador'), findsNothing);
    });

    testWidgets('si la API lo rechaza (FORBIDDEN_TEAM), el error se ve en español', (tester) async {
      final sse = FakeSse()..snapshot = matchJson();
      final api = FakeApi()..error('PUT /matches/m-derbi/score', 403, 'FORBIDDEN_TEAM');
      await pumpApp(tester, api: api, sse: sse, user: riberaEditor(), location: '/partido/m-derbi');

      await tester.tap(find.text('Corregir marcador'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Guardar'));
      await tester.pumpAndSettle();
      expect(find.text('Solo los editores de este equipo pueden hacerlo.'), findsOneWidget);
    });

    testWidgets('con corrección manual sobre el proveedor se puede volver al dato automático', (tester) async {
      final sse = FakeSse()..snapshot = matchJson(manualOverride: true, hasProvider: true, source: 'editor');
      final api = FakeApi()
        ..on('DELETE /matches/m-derbi/override', (_) => jsonResponse(matchJson(source: 'provider', hasProvider: true)));
      await pumpApp(tester, api: api, sse: sse, user: riberaEditor(), location: '/partido/m-derbi');

      await tester.tap(find.text('Volver al dato automático'));
      await tester.pumpAndSettle();
      expect(api.called('DELETE /matches/m-derbi/override'), hasLength(1));
      expect(find.text('Se muestra de nuevo el dato del proveedor'), findsOneWidget);
    });
  });
}

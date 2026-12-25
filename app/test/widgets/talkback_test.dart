import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:viralsports/core/providers.dart';

import '../helpers.dart';

/// Defectos que salieron al recorrer la app con TalkBack (sesión 5, RNF-12).
///
/// Los recorridos Maestro tocan por coordenadas y no los ven: aquí se activa el nodo como lo hace un lector de
/// pantalla, con la acción semántica `tap`.
void main() {
  RegExp re(String pattern) => RegExp('^$pattern\$', dotAll: true);

  testWidgets('la fila del partido se abre desde el lector de pantalla', (tester) async {
    final handle = tester.ensureSemantics();
    final api = FakeApi()
      ..json('GET /home', {
        ...emptyHome(),
        'matches': [matchJson()],
      });
    await pumpApp(tester, api: api, sse: FakeSse()..snapshot = matchJson());

    tester.semantics.tap(find.semantics.byLabel(re(r'Atlético Ribera 1, Montaña CF 0\. En directo.*')));
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('match-score')), findsOneWidget);
    handle.dispose();
  });

  testWidgets('las tarjetas de noticia, propia y externa, se anuncian como botón', (tester) async {
    final handle = tester.ensureSemantics();
    final api = FakeApi()
      ..json('GET /home', {
        ...emptyHome(),
        'latestNews': [newsCardJson()],
        'latestExternal': [externalJson()],
      });
    await pumpApp(tester, api: api);

    final own = tester.getSemantics(find.bySemanticsLabel(re('.*El Ribera prepara el derbi.*')));
    expect(own, isSemantics(isButton: true, hasTapAction: true));
    await scrollTo(tester, find.text('Medio externo'));
    final external = tester.getSemantics(find.bySemanticsLabel(re('Medio externo.*')));
    expect(external, isSemantics(isButton: true, hasTapAction: true));
    // El enlace a la nota original sigue siendo un botón aparte.
    expect(find.bySemanticsLabel(re(r'Leer en Diario Ejemplo \(ficticio\)')), findsOneWidget);
    handle.dispose();
  });

  testWidgets('ficha: «Seguir» es un control propio, separado del nombre, y se puede activar', (tester) async {
    final handle = tester.ensureSemantics();
    final api = FakeApi()..json('GET /teams/atletico-ribera', teamDetailJson());
    final container = await pumpApp(tester, api: api, location: '/equipo/atletico-ribera');

    tester.semantics.tap(find.semantics.byLabel('Seguir a Atlético Ribera'));
    await tester.pumpAndSettle();

    expect(container.read(followedTeamsProvider), hasLength(1));
    handle.dispose();
  });

  testWidgets('lista de equipos: la estrella de seguir se puede activar', (tester) async {
    final handle = tester.ensureSemantics();
    final api = FakeApi()
      ..json('GET /sports', {'items': <Object>[]})
      ..json('GET /teams', {
        'items': [teamJson()],
        'nextOffset': null,
      });
    final container = await pumpApp(tester, api: api, location: '/equipos');

    tester.semantics.tap(find.semantics.byLabel('Seguir a Atlético Ribera'));
    await tester.pumpAndSettle();

    expect(container.read(followedTeamsProvider), hasLength(1));
    handle.dispose();
  });
}

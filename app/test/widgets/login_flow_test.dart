import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import '../helpers.dart';

/// Entrar desde la pestaña Cuenta (RF-17), tal como lo hace una persona y el recorrido Maestro 4.
///
/// Fallo encontrado en el emulador (sesión 4): al abrirse la sesión, el router se refrescaba y volvía a
/// crear la página `/entrar` abierta con `push`; el formulario viejo ya no estaba montado, no volvía atrás
/// y quedaba encima un formulario vacío aunque la sesión sí estaba abierta.
void main() {
  Future<void> fillAndSubmit(WidgetTester tester) async {
    await tester.enterText(find.byType(TextFormField).at(0), 'aficionada@viralsports.test');
    await tester.enterText(find.byType(TextFormField).at(1), 'x' * 10);
    await tester.tap(find.widgetWithText(FilledButton, 'Entrar'));
    await tester.pumpAndSettle();
  }

  testWidgets('desde Cuenta: entrar vuelve a Cuenta con la sesión abierta, sin formulario encima', (tester) async {
    final api = FakeApi()..json('POST /auth/login', {'token': 'tok-nuevo', 'user': userJson()});
    await pumpApp(tester, api: api, location: '/cuenta');

    await tester.tap(find.widgetWithText(FilledButton, 'Entrar'));
    await tester.pumpAndSettle();
    expect(find.byType(TextFormField), findsNWidgets(2));

    await fillAndSubmit(tester);

    expect(find.text('Hola, AficionadaRoja'), findsOneWidget);
    expect(find.byType(TextFormField), findsNothing, reason: 'no debe quedar un formulario de entrar encima');
  });

  testWidgets('desde una ruta que exige sesión: entrar lleva a esa ruta (?desde=)', (tester) async {
    final api = FakeApi()
      ..json('POST /auth/login', {
        'token': 'tok-nuevo',
        'user': userJson(
          id: 'u-editora-ribera',
          displayName: 'EditoraRibera',
          editorTeams: [
            {'id': 't-ribera', 'name': 'Atlético Ribera', 'shortName': 'Ribera', 'sportId': 'futbol'},
          ],
        ),
      });
    await pumpApp(tester, api: api, location: '/editor/noticia');
    expect(find.byType(TextFormField), findsNWidgets(2), reason: 'un visitante va a /entrar?desde=…');

    await fillAndSubmit(tester);

    expect(find.text('Nueva noticia'), findsOneWidget);
  });
}

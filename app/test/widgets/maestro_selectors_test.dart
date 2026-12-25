import 'package:flutter_test/flutter_test.dart';

import '../helpers.dart';

/// Etiquetas de accesibilidad de las que dependen los recorridos de `.maestro/`.
/// Maestro lee este mismo árbol: si una etiqueta cambia, esta prueba falla antes que el recorrido.
void main() {
  RegExp re(String pattern) => RegExp('^$pattern\$', dotAll: true);

  testWidgets('inicio: tarjeta externa con atribución y botón «Leer en…»; fila del partido', (tester) async {
    final handle = tester.ensureSemantics();
    final api = FakeApi()
      ..json('GET /home', {
        ...emptyHome(),
        'latestNews': [newsCardJson()],
        'latestExternal': [externalJson()],
        'matches': [matchJson()],
      });
    await pumpApp(tester, api: api);

    expect(find.bySemanticsLabel(re(r'Atlético Ribera \d+, Montaña CF \d+\. En directo.*')), findsOneWidget);
    expect(find.bySemanticsLabel(re('.*El Ribera prepara el derbi con la plantilla al completo.*')), findsOneWidget);
    await scrollTo(tester, find.text('Medio externo'));
    expect(find.bySemanticsLabel(re(r'Medio externo.*')), findsOneWidget);
    expect(find.bySemanticsLabel(re(r'.*Fuente de la noticia: Fuente: Diario Ejemplo \(ficticio\).*')), findsOneWidget);
    expect(find.bySemanticsLabel(re(r'Leer en Diario Ejemplo \(ficticio\)')), findsOneWidget);
    handle.dispose();
  });

  testWidgets('noticia: título (encabezado), autor, cuerpo y equipos son nodos propios, no uno solo', (tester) async {
    // Sin límites semánticos, Flutter fundía toda la noticia en un nodo: TalkBack la leía de un tirón,
    // el título perdía la marca de encabezado y Maestro no encontraba «La semana de…» (recorrido 1).
    final handle = tester.ensureSemantics();
    final api = FakeApi()..json('GET /news/n-derbi', newsArticleJson());
    await pumpApp(tester, api: api, location: '/noticia/n-derbi');

    final title = find.bySemanticsLabel(re('El Ribera prepara el derbi con la plantilla al completo'));
    expect(title, findsOneWidget);
    expect(tester.getSemantics(title).flagsCollection.isHeader, isTrue);
    expect(find.bySemanticsLabel(re('Por EditoraRibera.*')), findsOneWidget);
    expect(find.bySemanticsLabel(re('La semana de entrenamientos terminó sin novedades.*')), findsOneWidget);
    expect(find.bySemanticsLabel(re('Equipos relacionados')), findsOneWidget);
    handle.dispose();
  });

  testWidgets('partido: marcador anunciado entero y estado «Actualización en directo» (recorridos 2 y 5)', (tester) async {
    // La línea de estado se anuncia junta («Actualizado hace X\nActualización en directo»): se busca con .* delante.
    final handle = tester.ensureSemantics();
    final sse = FakeSse()..snapshot = matchJson();
    await pumpApp(tester, api: FakeApi(), sse: sse, location: '/partido/m-derbi');

    expect(find.bySemanticsLabel(re(r'Atlético Ribera 1, Montaña CF 0\. En directo.*')), findsOneWidget);
    expect(find.bySemanticsLabel(re('.*Actualización en directo.*')), findsOneWidget);
    handle.dispose();
  });

  testWidgets('pestañas de la barra inferior', (tester) async {
    final handle = tester.ensureSemantics();
    await pumpApp(tester, api: FakeApi());
    for (final tab in ['Inicio', 'Resultados', 'Equipos', 'Cuenta']) {
      expect(find.bySemanticsLabel(re('$tab.*')), findsWidgets, reason: tab);
    }
    handle.dispose();
  });

  testWidgets('hilo con sesión: caja «Escribe una respuesta», «Enviar respuesta» y menú del mensaje', (tester) async {
    final handle = tester.ensureSemantics();
    final api = FakeApi()
      ..json('GET /forum/threads/th-normas', threadJson())
      ..json('GET /forum/threads/th-normas/posts', {
        'items': [postJson(id: 'p-2', body: '¡Vamos Ribera!', authorId: 'u-aficionada', authorName: 'AficionadaRoja')],
        'nextCursor': null,
      });
    await pumpApp(tester, api: api, user: riberaEditor(), location: '/hilo/th-normas');

    expect(find.bySemanticsLabel('Enviar respuesta'), findsOneWidget);
    expect(find.bySemanticsLabel('Acciones del mensaje de AficionadaRoja'), findsOneWidget);
    expect(find.text('Escribe una respuesta'), findsOneWidget);
    handle.dispose();
  });

  testWidgets('lista de equipos: la fila empieza por el nombre del equipo', (tester) async {
    final handle = tester.ensureSemantics();
    final api = FakeApi()
      ..json('GET /sports', {'items': <Object>[]})
      ..json('GET /teams', {
        'items': [teamJson()],
        'nextOffset': null,
      });
    await pumpApp(tester, api: api, location: '/equipos');
    expect(find.bySemanticsLabel(re('Atlético Ribera.*')), findsOneWidget);
    handle.dispose();
  });
}

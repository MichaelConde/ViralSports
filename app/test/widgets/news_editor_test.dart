import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:viralsports/features/editor/news_editor_screen.dart';

import '../helpers.dart';

/// `/editor/noticia` (RF-05): solo con formulario para editores; la API vuelve a comprobarlo.
void main() {
  testWidgets('un visitante es llevado a entrar', (tester) async {
    await pumpApp(tester, api: FakeApi(), location: '/editor/noticia');
    expect(find.widgetWithText(AppBar, 'Entrar'), findsOneWidget);
    expect(find.text('Publicar ahora'), findsNothing);
  });

  testWidgets('un usuario sin equipos ve un aviso y ningún formulario', (tester) async {
    await pumpApp(tester, api: FakeApi(), user: fanUser(), location: '/editor/noticia');
    expect(find.text('Solo los editores de un equipo pueden escribir noticias.'), findsOneWidget);
    expect(find.byType(TextFormField), findsNothing);
    expect(find.text('Publicar ahora'), findsNothing);
  });

  testWidgets('el editor publica: POST /news y abre la noticia creada', (tester) async {
    final api = FakeApi()
      ..on('POST /news', (_) => jsonResponse({'id': 'n-nueva'}, status: 201))
      ..json('GET /news/n-nueva', {
        ...newsArticleJson(id: 'n-nueva'),
        'title': 'Victoria en el derbi',
      });
    await pumpApp(tester, api: api, user: riberaEditor(), location: '/editor/noticia?equipo=t-ribera');

    await tester.enterText(find.widgetWithText(TextFormField, 'Titular'), 'Victoria en el derbi');
    await tester.enterText(find.widgetWithText(TextFormField, 'Entradilla'), 'El Ribera gana 2-0.');
    await tester.enterText(find.widgetWithText(TextFormField, 'Texto'), 'Crónica escrita por la editora.');
    await scrollTo(tester, find.text('Publicar ahora'));
    await tester.tap(find.text('Publicar ahora'));
    await tester.pumpAndSettle();

    expect(api.lastBody('POST /news'), {
      'teamId': 't-ribera',
      'title': 'Victoria en el derbi',
      'summary': 'El Ribera gana 2-0.',
      'body': 'Crónica escrita por la editora.',
      'coverImagePath': null,
      'relatedTeamIds': <Object>[],
      'sourceName': null,
      'sourceUrl': null,
      'status': 'published',
    });
    expect(find.text('Noticia publicada'), findsOneWidget);
    expect(find.text('Victoria en el derbi'), findsOneWidget);
  });

  testWidgets('si se basa en otro medio, nombre y enlace van juntos (se cita y enlaza)', (tester) async {
    final api = FakeApi()..on('POST /news', (_) => jsonResponse({'id': 'n-nueva'}, status: 201));
    await pumpApp(tester, api: api, user: riberaEditor(), location: '/editor/noticia');

    await tester.enterText(find.widgetWithText(TextFormField, 'Titular'), 'Fichaje confirmado');
    await tester.enterText(find.widgetWithText(TextFormField, 'Texto'), 'Con nuestras palabras.');
    await scrollTo(tester, find.widgetWithText(TextFormField, 'Nombre del medio'));
    await tester.enterText(find.widgetWithText(TextFormField, 'Nombre del medio'), 'Diario Ejemplo');
    await scrollTo(tester, find.text('Publicar ahora'));
    await tester.tap(find.text('Publicar ahora'));
    await tester.pumpAndSettle();

    expect(find.text('El nombre del medio y el enlace van juntos.'), findsWidgets);
    expect(api.called('POST /news'), isEmpty);

    await tester.enterText(find.widgetWithText(TextFormField, 'Enlace a la nota original'), 'diario-ejemplo.test/x');
    await scrollTo(tester, find.text('Publicar ahora'));
    await tester.tap(find.text('Publicar ahora'));
    await tester.pumpAndSettle();
    expect(find.text('Escribe un enlace completo que empiece por https://'), findsOneWidget);
    expect(api.called('POST /news'), isEmpty);

    await tester.enterText(
      find.widgetWithText(TextFormField, 'Enlace a la nota original'),
      'https://diario-ejemplo.test/x',
    );
    await scrollTo(tester, find.text('Guardar borrador'));
    await tester.tap(find.text('Guardar borrador'));
    await tester.pumpAndSettle();
    final body = api.lastBody('POST /news');
    expect(body['sourceName'], 'Diario Ejemplo');
    expect(body['sourceUrl'], 'https://diario-ejemplo.test/x');
    expect(body['status'], 'draft');
  });

  testWidgets('la foto se sube con POST /uploads y la ruta viaja en la noticia', (tester) async {
    final api = FakeApi()
      ..on('POST /uploads', (_) => jsonResponse({'path': '/media/portada.jpg'}, status: 201))
      ..on('POST /news', (_) => jsonResponse({'id': 'n-nueva'}, status: 201));
    await pumpApp(
      tester,
      api: api,
      user: riberaEditor(),
      location: '/editor/noticia',
      overrides: [
        imagePickerProvider.overrideWithValue(() async => (bytes: [0xFF, 0xD8, 0xFF], name: 'portada.jpg')),
      ],
    );

    await tester.enterText(find.widgetWithText(TextFormField, 'Titular'), 'Con foto propia');
    await tester.enterText(find.widgetWithText(TextFormField, 'Texto'), 'Texto.');

    await scrollTo(tester, find.text('Elegir foto'));
    await tester.tap(find.text('Elegir foto'));
    await tester.pumpAndSettle();
    expect(api.called('POST /uploads'), hasLength(1));
    await scrollTo(tester, find.text('Quitar foto'));
    expect(find.text('Quitar foto'), findsOneWidget);
    await scrollTo(tester, find.text('Guardar borrador'));
    await tester.tap(find.text('Guardar borrador'));
    await tester.pumpAndSettle();
    expect(api.lastBody('POST /news')['coverImagePath'], '/media/portada.jpg');
  });

  testWidgets('el editor de otro equipo solo puede elegir SU equipo', (tester) async {
    await pumpApp(tester, api: FakeApi(), user: halconesEditor(), location: '/editor/noticia?equipo=t-ribera');
    expect(find.text('Halcones de Austin'), findsOneWidget);
    expect(find.text('Atlético Ribera'), findsNothing);
  });

  testWidgets('en la ficha, «Escribir noticia» solo aparece al editor de ese equipo', (tester) async {
    final api = FakeApi()..json('GET /teams/atletico-ribera', teamDetailJson());
    await pumpApp(tester, api: api, user: halconesEditor(), location: '/equipo/atletico-ribera');
    expect(find.text('Escribir noticia'), findsNothing);
  });

  testWidgets('…y al editor del equipo lo lleva al formulario con su equipo elegido', (tester) async {
    final api = FakeApi()..json('GET /teams/atletico-ribera', teamDetailJson());
    await pumpApp(tester, api: api, user: riberaEditor(), location: '/equipo/atletico-ribera');
    await tester.tap(find.text('Escribir noticia'));
    await tester.pumpAndSettle();
    expect(find.text('Nueva noticia'), findsOneWidget);
    expect(find.text('Atlético Ribera'), findsOneWidget);
  });
}

import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import '../helpers.dart';

FakeApi _forumApi() => FakeApi()
  ..json('GET /teams/t-ribera/forum/threads', {
    'pinned': [threadJson(pinned: true)],
    'items': [threadJson(id: 'th-previa', title: 'Previa del derbi', postCount: 0)],
    'nextCursor': null,
  })
  ..json('GET /forum/threads/th-normas', threadJson(pinned: true))
  ..json('GET /forum/threads/th-normas/posts', {
    'items': [
      postJson(id: 'p-1', body: 'Respeto ante todo. Los mensajes ofensivos se ocultan.'),
      postJson(
        id: 'p-2',
        body: '¡Vamos Ribera! Hoy toca ganar el derbi.',
        authorId: 'u-aficionada',
        authorName: 'AficionadaRoja',
        createdAt: testNow.subtract(const Duration(minutes: 5)),
      ),
      postJson(id: 'p-3', body: 'x', state: 'deleted', deletedAuthor: true),
    ],
    'nextCursor': null,
  });

/// Menú «Acciones del mensaje de {autor}» (sin `find.byTooltip`: no ve el Tooltip de material_ui).
Finder _postMenu(String author) => find.byWidgetPredicate(
      (w) => w is PopupMenuButton && w.tooltip == 'Acciones del mensaje de $author',
    );

/// Foro (RF-12 a RF-16): se lee sin cuenta; publicar, responder y moderar exigen sesión.
void main() {
  group('lista de hilos', () {
    testWidgets('sin sesión: se leen los hilos pero no hay botón «Nuevo hilo»', (tester) async {
      await pumpApp(tester, api: _forumApi(), location: '/equipo/t-ribera/foro');

      expect(find.text('Normas del foro del Ribera'), findsOneWidget);
      expect(find.text('Previa del derbi'), findsOneWidget);
      expect(find.text('Fijado'), findsOneWidget);
      expect(find.text('Nuevo hilo'), findsNothing);
      expect(find.text('Entra para publicar'), findsOneWidget);

      await tester.tap(find.text('Entra para publicar'));
      await tester.pumpAndSettle();
      expect(find.widgetWithText(AppBar, 'Entrar'), findsOneWidget);
    });

    testWidgets('con sesión aparece «Nuevo hilo»', (tester) async {
      await pumpApp(tester, api: _forumApi(), user: fanUser(), location: '/equipo/t-ribera/foro');
      expect(find.text('Nuevo hilo'), findsOneWidget);
      expect(find.text('Entra para publicar'), findsNothing);
    });

    testWidgets('abrir «nuevo hilo» sin sesión manda a entrar', (tester) async {
      await pumpApp(tester, api: _forumApi(), location: '/equipo/t-ribera/foro/nuevo');
      expect(find.widgetWithText(AppBar, 'Entrar'), findsOneWidget);
      expect(find.text('Título del hilo'), findsNothing);
    });

    testWidgets('un foro vacío invita a abrir el primer hilo', (tester) async {
      final api = FakeApi()
        ..json('GET /teams/t-ribera/forum/threads', {'pinned': <Object>[], 'items': <Object>[], 'nextCursor': null});
      await pumpApp(tester, api: api, location: '/equipo/t-ribera/foro');
      expect(find.text('Todavía no hay hilos. Abre el primero.'), findsOneWidget);
    });
  });

  group('hilo', () {
    testWidgets('sin sesión: se lee, sin caja de respuesta, y los borrados se nombran', (tester) async {
      await pumpApp(tester, api: _forumApi(), location: '/hilo/th-normas');

      expect(find.text('¡Vamos Ribera! Hoy toca ganar el derbi.'), findsOneWidget);
      expect(find.text('Mensaje borrado por su autor'), findsOneWidget);
      expect(find.text('Usuario eliminado'), findsOneWidget);
      expect(find.text('Entra para responder'), findsOneWidget);
      expect(find.byType(TextField), findsNothing);
      expect(find.byIcon(Icons.more_vert), findsNothing);
    });

    testWidgets('con sesión: responder añade el mensaje al final sin recargar', (tester) async {
      final api = _forumApi()
        ..on(
          'POST /forum/threads/th-normas/posts',
          (req) => jsonResponse(
            postJson(id: 'p-4', body: 'Yo también voy al estadio', authorId: 'u-aficionada', createdAt: testNow),
            status: 201,
          ),
        );
      await pumpApp(tester, api: api, user: fanUser(), location: '/hilo/th-normas');

      await tester.enterText(find.byType(TextField), '  Yo también voy al estadio  ');
      await tester.tap(find.byIcon(Icons.send));
      await tester.pumpAndSettle();

      expect(api.lastBody('POST /forum/threads/th-normas/posts'), {'body': 'Yo también voy al estadio'});
      expect(find.text('Yo también voy al estadio'), findsOneWidget);
      // La caja queda vacía para el siguiente mensaje.
      expect(tester.widget<TextField>(find.byType(TextField)).controller!.text, isEmpty);
    });

    testWidgets('el cupo de mensajes se explica en español (POST_TOO_SOON)', (tester) async {
      final api = _forumApi()..error('POST /forum/threads/th-normas/posts', 429, 'POST_TOO_SOON');
      await pumpApp(tester, api: api, user: fanUser(), location: '/hilo/th-normas');

      await tester.enterText(find.byType(TextField), 'Otra vez');
      await tester.tap(find.byIcon(Icons.send));
      await tester.pumpAndSettle();
      expect(find.text('Espera unos segundos antes de volver a publicar.'), findsOneWidget);
    });

    testWidgets('el autor ve hasta cuándo puede editar (15 minutos)', (tester) async {
      await pumpApp(tester, api: _forumApi(), user: fanUser(), location: '/hilo/th-normas');
      expect(find.textContaining('Puedes editarlo o borrarlo hasta las'), findsOneWidget);
    });

    testWidgets('el editor del equipo oculta un mensaje y lo ve marcado', (tester) async {
      final api = _forumApi()..on('POST /forum/posts/p-2/hide', (_) => jsonResponse(null, status: 204));
      await pumpApp(tester, api: api, user: riberaEditor(), location: '/hilo/th-normas');

      // Menú del mensaje de la aficionada.
      await tester.tap(_postMenu('AficionadaRoja'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Ocultar'));
      await tester.pumpAndSettle();

      expect(api.called('POST /forum/posts/p-2/hide'), hasLength(1));
      expect(find.text('Oculto por moderación. Solo lo ven los editores.'), findsOneWidget);
    });

    testWidgets('el editor de OTRO equipo no tiene herramientas de moderación aquí', (tester) async {
      await pumpApp(tester, api: _forumApi(), user: halconesEditor(), location: '/hilo/th-normas');
      await tester.tap(_postMenu('AficionadaRoja'));
      await tester.pumpAndSettle();
      expect(find.text('Ocultar'), findsNothing);
      expect(find.text('Reportar'), findsOneWidget);
    });
  });
}

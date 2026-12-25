import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:viralsports/core/router.dart';

import '../helpers.dart';

/// Recorridos principales sin cuenta (los mismos que los de Maestro, con la API simulada).
void main() {
  testWidgets('inicio → noticia propia → equipo relacionado', (tester) async {
    final api = FakeApi()
      ..json('GET /home', {
        ...emptyHome(),
        'latestNews': [newsCardJson()],
        'latestExternal': [externalJson()],
        'matches': [matchJson()],
      })
      ..json('GET /news/n-derbi', newsArticleJson())
      ..json('GET /teams/montana-cf', teamDetailJson(team: teamJson(ref: montanaRef())));
    await pumpApp(tester, api: api);

    expect(find.text('Últimas noticias'), findsOneWidget);
    // La noticia externa siempre lleva su fuente visible.
    await scrollTo(tester, find.text('Medio externo'));
    expect(find.text('En otros medios'), findsOneWidget);
    expect(find.text('Fuente: Diario Ejemplo (ficticio) · Ana Ruiz'), findsOneWidget);

    final ownNews = find.text('El Ribera prepara el derbi con la plantilla al completo');
    await scrollTo(tester, ownNews, delta: -200);
    await tester.tap(ownNews);
    await tester.pumpAndSettle();
    expect(find.text('La semana de entrenamientos terminó sin novedades en la enfermería.'), findsOneWidget);
    expect(find.textContaining('Por EditoraRibera'), findsOneWidget);
    expect(find.text('Equipos relacionados'), findsOneWidget);

    await scrollTo(tester, find.widgetWithText(ActionChip, 'Montaña CF'));
    await tester.tap(find.widgetWithText(ActionChip, 'Montaña CF'));
    await tester.pumpAndSettle();
    expect(api.called('GET /teams/montana-cf'), hasLength(1));
    expect(find.text('Foro del equipo'), findsOneWidget);
  });

  testWidgets('una noticia propia basada en otro medio lo cita y enlaza la nota original', (tester) async {
    final opened = <Uri>[];
    final api = FakeApi()
      ..json(
        'GET /news/n-derbi',
        newsArticleJson(source: {'name': 'Diario Ejemplo (ficticio)', 'url': 'https://diario-ejemplo.test/nota'}),
      );
    await pumpApp(
      tester,
      api: api,
      location: '/noticia/n-derbi',
      openUrl: (u) async {
        opened.add(u);
        return true;
      },
    );

    expect(find.text('Basada en información de Diario Ejemplo (ficticio)'), findsOneWidget);
    await tester.ensureVisible(find.text('Ver la nota original en Diario Ejemplo (ficticio)'));
    await tester.tap(find.text('Ver la nota original en Diario Ejemplo (ficticio)'));
    await tester.pump();
    expect(opened, [Uri.parse('https://diario-ejemplo.test/nota')]);
  });

  testWidgets('inicio → noticia externa con extracto → «Leer la nota completa» abre el medio', (tester) async {
    final opened = <Uri>[];
    final api = FakeApi()..json('GET /home', {...emptyHome(), 'latestExternal': [externalJson()]});
    await pumpApp(
      tester,
      api: api,
      openUrl: (u) async {
        opened.add(u);
        return true;
      },
    );

    await tester.tap(find.text('El Atlético Ribera llega al derbi como líder'));
    await tester.pumpAndSettle();
    // Llega el artículo desde la lista: no hace falta otra petición.
    expect(api.called('GET /external-news/e-1'), isEmpty);
    expect(find.text('Esto es un extracto. La nota completa está en Diario Ejemplo (ficticio).'), findsOneWidget);

    await tester.tap(find.text('Leer la nota completa en Diario Ejemplo (ficticio)'));
    await tester.pump();
    expect(opened, [Uri.parse('https://diario-ejemplo.test/deportes/demo-1')]);
  });

  testWidgets('/externa/:id sin artículo previo lo pide a la API', (tester) async {
    final api = FakeApi()..json('GET /external-news/e-1', externalJson());
    await pumpApp(tester, api: api, location: '/externa/e-1');
    expect(api.called('GET /external-news/e-1'), hasLength(1));
    expect(find.text('El Atlético Ribera llega al derbi como líder'), findsOneWidget);
  });

  testWidgets('«Fuentes y créditos» lista los medios con lo que permite su licencia (RF-24)', (tester) async {
    final api = FakeApi()
      ..json('GET /sources', {
        'items': [
          {
            'slug': 'diario-ejemplo',
            'name': 'Diario Ejemplo (ficticio)',
            'homepageUrl': 'https://diario-ejemplo.test/',
            'contentMode': 'snippet',
            'licenseName': null,
            'licenseUrl': null,
          },
        ],
        'dataSources': [
          {
            'id': 'openligadb',
            'name': 'OpenLigaDB',
            'text': 'Datos de OpenLigaDB, con licencia ODbL 1.0',
            'url': 'https://www.openligadb.de',
            'licenseName': 'ODbL 1.0',
            'licenseUrl': 'https://opendatacommons.org/licenses/odbl/1-0/',
          },
        ],
      });
    await pumpApp(tester, api: api);
    await tester.ensureVisible(find.text('Fuentes y créditos'));
    await tester.tap(find.text('Fuentes y créditos'));
    await tester.pumpAndSettle();

    expect(find.text('Marcadores y clasificaciones'), findsOneWidget);
    expect(find.text('Datos de OpenLigaDB, con licencia ODbL 1.0'), findsOneWidget);
    expect(find.text('ODbL 1.0'), findsOneWidget);
    await tester.scrollUntilVisible(find.text('Visitar Diario Ejemplo (ficticio)'), 200);
    expect(find.text('Diario Ejemplo (ficticio)'), findsOneWidget);
    expect(find.text('Titular, extracto que publica el propio medio y enlace'), findsOneWidget);
    expect(find.text('Visitar Diario Ejemplo (ficticio)'), findsOneWidget);
  });

  testWidgets('sin directos, el inicio enseña los próximos partidos con su día', (tester) async {
    final api = FakeApi()
      ..json('GET /home', {
        'followedNews': <Object>[],
        'latestNews': <Object>[],
        'followedExternal': <Object>[],
        'latestExternal': <Object>[],
        'matches': [
          matchJson(status: 'scheduled', score1: null, score2: null, detail: null, kickoffAt: testNow.add(const Duration(days: 1))),
        ],
      });
    await pumpApp(tester, api: api);
    expect(find.text('Próximos partidos'), findsOneWidget);
    expect(find.textContaining('Mañana · '), findsOneWidget);
  });

  testWidgets('Resultados pide el día local como rango UTC y abre el partido', (tester) async {
    final sse = FakeSse()..snapshot = matchJson();
    final api = FakeApi()..json('GET /matches', {'items': [matchJson()]});
    await pumpApp(tester, api: api, sse: sse);

    await tester.tap(find.text('Resultados'));
    await tester.pumpAndSettle();
    final query = api.called('GET /matches').single.url.queryParameters;
    final from = DateTime.parse(query['from']!);
    final to = DateTime.parse(query['to']!);
    expect(from.isUtc && to.isUtc, isTrue);
    expect(from.toLocal().hour, 0);
    expect(find.text('Liga Ficticia'), findsOneWidget);
    expect(find.text('Hoy'), findsOneWidget);

    await tester.tap(find.text('Montaña CF'));
    await tester.pumpAndSettle();
    expect(find.text('1 - 0'), findsOneWidget);
    expect(sse.openCount, 1);
  });

  testWidgets('seguir un equipo lo guarda en el teléfono y el inicio lo pide en ?follow=', (tester) async {
    final api = FakeApi()..json('GET /teams/atletico-ribera', teamDetailJson());
    final container = await pumpApp(tester, api: api, location: '/equipo/atletico-ribera');

    await tester.tap(find.text('Seguir'));
    await tester.pumpAndSettle();
    expect(find.text('Siguiendo'), findsOneWidget);

    container.read(routerProvider).go('/');
    await tester.pumpAndSettle();
    expect(api.called('GET /home').last.url.queryParameters['follow'], 't-ribera');
  });
}

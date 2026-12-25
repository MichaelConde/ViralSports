import 'dart:async';
import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_riverpod/misc.dart' show Override;
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:viralsports/app.dart';
import 'package:viralsports/core/api/token_holder.dart';
import 'package:viralsports/core/cache/cache_store.dart';
import 'package:viralsports/core/config.dart';
import 'package:viralsports/core/providers.dart';
import 'package:viralsports/core/router.dart';
import 'package:viralsports/core/theme/app_theme.dart';
import 'package:viralsports/features/account/session_controller.dart';
import 'package:viralsports/features/account/user.dart';
import 'package:viralsports/features/external_news/ui/open_original.dart';
import 'package:viralsports/l10n/app_localizations.dart';

// ─────────────────────────────── Configuración común ───────────────────────────────

final testOrigin = Uri.parse('http://api.test');

AppConfig testConfig() => AppConfig(apiOrigin: testOrigin);

/// Instante fijo de las pruebas: miércoles 17 de diciembre de 2026, 18:00 UTC.
final testNow = DateTime.utc(2026, 12, 17, 18);

/// Textos en español sin montar widgets.
AppLocalizations get es => lookupAppLocalizations(const Locale('es'));

http.Response jsonResponse(Object? body, {int status = 200, Map<String, String> headers = const {}}) =>
    http.Response.bytes(
      utf8.encode(jsonEncode(body)),
      status,
      headers: {'content-type': 'application/json; charset=utf-8', ...headers},
    );

http.Response errorResponse(int status, String code, {Map<String, String> headers = const {}}) =>
    jsonResponse({
      'error': {'code': code, 'message': 'mensaje técnico $code'},
    }, status: status, headers: headers);

// ─────────────────────────────── API simulada ───────────────────────────────

typedef FakeHandler = FutureOr<http.Response> Function(http.Request request);

/// API simulada por rutas exactas `"MÉTODO /ruta"` (sin el prefijo `/v1`).
/// Lo que no está registrado responde 404 `NOT_FOUND`. Anota todas las peticiones.
class FakeApi {
  FakeApi() {
    json('GET /home', emptyHome());
  }

  final _routes = <String, FakeHandler>{};
  final requests = <http.Request>[];

  void on(String route, FakeHandler handler) => _routes[route] = handler;

  void json(String route, Object? body, {int status = 200}) =>
      _routes[route] = (_) => jsonResponse(body, status: status);

  void error(String route, int status, String code) => _routes[route] = (_) => errorResponse(status, code);

  /// El teléfono no tiene red para esta ruta.
  void offline(String route) => _routes[route] = (_) => throw http.ClientException('sin red');

  bool handles(String route) => _routes.containsKey(route);

  static String routeOf(http.BaseRequest r) {
    final path = r.url.path.startsWith('/v1/') ? r.url.path.substring(3) : r.url.path;
    return '${r.method} $path';
  }

  late final http.Client client = MockClient((req) async {
    requests.add(req);
    final handler = _routes[routeOf(req)];
    if (handler == null) return errorResponse(404, 'NOT_FOUND');
    return handler(req);
  });

  List<http.Request> called(String route) => requests.where((r) => routeOf(r) == route).toList();

  /// Cuerpo JSON de la última petición a [route].
  Map<String, Object?> lastBody(String route) =>
      (jsonDecode(called(route).last.body) as Map).cast<String, Object?>();
}

/// Canal SSE simulado: cada conexión es un [StreamController] que la prueba alimenta.
class FakeSse {
  final connections = <StreamController<List<int>>>[];
  final requests = <http.BaseRequest>[];

  /// Estado HTTP con el que responden las conexiones nuevas (p. ej. 429 `TOO_MANY_STREAMS`).
  int status = 200;
  String errorCode = 'TOO_MANY_STREAMS';

  /// Sin red: la conexión ni siquiera llega al servidor.
  bool offline = false;

  /// Partido que el servidor manda como `snapshot` al abrir cada conexión.
  Map<String, Object?>? snapshot;

  http.Client newClient() => MockClient.streaming((req, _) async {
        requests.add(req);
        if (offline) throw http.ClientException('sin red');
        if (status != 200) {
          final body = utf8.encode(
            jsonEncode({
              'error': {'code': errorCode, 'message': 'x'},
            }),
          );
          return http.StreamedResponse(Stream.value(body), status, headers: {'content-type': 'application/json'});
        }
        final c = StreamController<List<int>>();
        connections.add(c);
        // Como el backend: `retry` y un `snapshot` nada más conectar.
        final first = snapshot;
        c.add(utf8.encode('retry: 3000\n\n'));
        if (first != null) c.add(utf8.encode('event: snapshot\ndata: ${jsonEncode(first)}\n\n'));
        return http.StreamedResponse(c.stream, 200, headers: {'content-type': 'text/event-stream'});
      });

  /// Conexiones que la app mantiene abiertas (alguien escucha y no se cerraron).
  int get openCount => connections.where((c) => c.hasListener && !c.isClosed).length;

  void sendRaw(String text) => connections.last.add(utf8.encode(text));

  void send(String event, Object? data) => sendRaw('event: $event\ndata: ${jsonEncode(data)}\n\n');

  /// El servidor corta la conexión actual.
  Future<void> dropLast() => connections.last.close();
}

// ─────────────────────────────── Montaje ───────────────────────────────

/// Arranca la app completa (router, tema, ARB) con la API simulada y la lleva a [location].
Future<ProviderContainer> pumpApp(
  WidgetTester tester, {
  required FakeApi api,
  AppUser? user,
  String location = '/',
  FakeSse? sse,
  CacheStore? cache,
  DateTime Function()? clock,
  UrlOpener? openUrl,
  List<Override> overrides = const [],
}) async {
  final tokens = TokenHolder(
    MemorySecureStore({
      if (user != null) TokenHolder.tokenKey: 'token-de-prueba',
      if (user != null) TokenHolder.userKey: jsonEncode(user.toJson()),
    }),
  );
  if (user != null) {
    await tokens.restore();
    // Al arrancar la app refresca `/me`: por defecto devuelve el mismo usuario.
    if (!api.handles('GET /me')) api.json('GET /me', user.toJson());
  }

  await tester.pumpWidget(
    ProviderScope(
      retry: (_, _) => null,
      overrides: [
        configProvider.overrideWithValue(testConfig()),
        httpClientProvider.overrideWithValue(api.client),
        streamClientFactoryProvider.overrideWithValue((sse ?? FakeSse()).newClient),
        cacheStoreProvider.overrideWithValue(cache ?? MemoryCacheStore()),
        tokenHolderProvider.overrideWithValue(tokens),
        initialUserProvider.overrideWithValue(user),
        clockProvider.overrideWithValue(clock ?? () => testNow),
        urlOpenerProvider.overrideWithValue(openUrl ?? (_) async => true),
        ...overrides,
      ],
      child: const ViralSportsApp(),
    ),
  );
  await tester.pumpAndSettle();
  final container = ProviderScope.containerOf(tester.element(find.byType(ViralSportsApp)));
  if (location != '/') {
    container.read(routerProvider).go(location);
    await tester.pumpAndSettle();
  }
  return container;
}

/// Desplaza la lista principal de la pantalla hasta que [finder] se construya y se vea
/// (las listas son perezosas: lo que está lejos no existe hasta acercarse). [delta] < 0 sube.
Future<void> scrollTo(WidgetTester tester, Finder finder, {double delta = 200}) async {
  await tester.scrollUntilVisible(finder, delta, scrollable: find.byType(Scrollable).first);
  await tester.pumpAndSettle();
}

/// Monta un widget suelto con tema y textos en español (sin router).
Widget wrapLocalized(Widget child, {List<Override> overrides = const []}) => ProviderScope(
      retry: (_, _) => null,
      overrides: [
        configProvider.overrideWithValue(testConfig()),
        clockProvider.overrideWithValue(() => testNow),
        ...overrides,
      ],
      child: MaterialApp(
        theme: buildAppTheme(),
        locale: const Locale('es'),
        supportedLocales: AppLocalizations.supportedLocales,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        home: Scaffold(body: child),
      ),
    );

// ─────────────────────────────── Datos de ejemplo (ficticios, como la semilla) ───────────────────────────────

Map<String, Object?> emptyHome() => {
      'followedNews': <Object>[],
      'latestNews': <Object>[],
      'followedExternal': <Object>[],
      'latestExternal': <Object>[],
      'matches': <Object>[],
    };

Map<String, Object?> teamRefJson({
  String id = 't-ribera',
  String name = 'Atlético Ribera',
  String shortName = 'Ribera',
  String slug = 'atletico-ribera',
  String color = '#B3261E',
}) =>
    {'id': id, 'name': name, 'shortName': shortName, 'slug': slug, 'primaryColor': color, 'logoPath': null};

Map<String, Object?> riberaRef() => teamRefJson();

Map<String, Object?> montanaRef() =>
    teamRefJson(id: 't-montana', name: 'Montaña CF', shortName: 'Montaña', slug: 'montana-cf', color: '#1E5AB3');

Map<String, Object?> matchJson({
  String id = 'm-derbi',
  String status = 'live',
  int? score1 = 1,
  int? score2 = 0,
  Map<String, Object?>? team1,
  Map<String, Object?>? team2,
  Map<String, Object?>? detail = const {'kind': 'manual', 'minute': 58, 'period': null},
  String source = 'editor',
  bool manualOverride = false,
  bool hasProvider = false,
  bool stale = false,
  DateTime? kickoffAt,
  DateTime? updatedAt,
}) =>
    {
      'id': id,
      'sport': {'id': 'futbol', 'name': 'Fútbol'},
      'competition': {'id': 'c-liga', 'name': 'Liga Ficticia'},
      'team1': team1 ?? riberaRef(),
      'team2': team2 ?? montanaRef(),
      'homeSide': 1,
      'kickoffAt': (kickoffAt ?? testNow.subtract(const Duration(hours: 1))).toIso8601String(),
      'status': status,
      'score1': score1,
      'score2': score2,
      'detail': detail,
      'source': source,
      'manualOverride': manualOverride,
      'hasProvider': hasProvider,
      'updatedAt': (updatedAt ?? testNow.subtract(const Duration(minutes: 2))).toIso8601String(),
      'stale': stale,
    };

Map<String, Object?> teamJson({Map<String, Object?>? ref}) {
  final r = ref ?? riberaRef();
  return {
    'id': r['id'],
    'sport': {'id': 'futbol', 'name': 'Fútbol'},
    'name': r['name'],
    'shortName': r['shortName'],
    'slug': r['slug'],
    'city': 'Ribera del Sol',
    'country': null,
    'primaryColor': r['primaryColor'],
    'logoPath': null,
    'hasLiveSource': false,
  };
}

Map<String, Object?> newsCardJson({
  String id = 'n-derbi',
  String title = 'El Ribera prepara el derbi con la plantilla al completo',
  Map<String, Object?>? team,
  Map<String, Object?>? source,
}) =>
    {
      'id': id,
      'title': title,
      'summary': 'El cuerpo técnico recupera a los lesionados.',
      'coverImagePath': null,
      'publishedAt': testNow.subtract(const Duration(hours: 3)).toIso8601String(),
      'team': team ?? riberaRef(),
      'authorName': 'EditoraRibera',
      'source': source,
    };

Map<String, Object?> newsArticleJson({String id = 'n-derbi', Map<String, Object?>? source}) => {
      ...newsCardJson(id: id, source: source),
      'body': 'La semana de entrenamientos terminó sin novedades en la enfermería.',
      'status': 'published',
      'relatedTeams': [montanaRef()],
      'updatedAt': testNow.subtract(const Duration(hours: 3)).toIso8601String(),
    };

Map<String, Object?> externalJson({
  String id = 'e-1',
  String contentMode = 'snippet',
  String title = 'El Atlético Ribera llega al derbi como líder',
  String? excerpt = 'El equipo suma cinco victorias seguidas.',
  String? body,
  String language = 'es',
}) =>
    {
      'id': id,
      'kind': 'external',
      'contentMode': contentMode,
      'title': title,
      'excerpt': excerpt,
      'body': body,
      'author': 'Ana Ruiz',
      'imageUrl': null,
      'language': language,
      'publishedAt': '2026-12-17T09:30:00.000Z',
      'originalUrl': 'https://diario-ejemplo.test/deportes/demo-1',
      'source': {
        'slug': 'diario-ejemplo',
        'name': 'Diario Ejemplo (ficticio)',
        'homepageUrl': 'https://diario-ejemplo.test/',
      },
      'attribution': {
        'text': 'Fuente: Diario Ejemplo (ficticio) · Ana Ruiz',
        'licenseName': contentMode == 'full_text' ? 'CC BY 4.0' : null,
        'licenseUrl': contentMode == 'full_text' ? 'https://creativecommons.org/licenses/by/4.0/' : null,
        'modificationsAllowed': false,
      },
      'teams': [
        {'id': 't-ribera', 'slug': 'atletico-ribera', 'name': 'Atlético Ribera'},
      ],
    };

Map<String, Object?> teamDetailJson({
  Map<String, Object?>? team,
  List<Map<String, Object?>> live = const [],
  List<Map<String, Object?>> upcoming = const [],
  Map<String, Object?>? lastResult,
  List<Map<String, Object?>> news = const [],
  List<Map<String, Object?>> external = const [],
  int threadCount = 1,
}) =>
    {
      'team': team ?? teamJson(),
      'news': news,
      'external': external,
      'liveMatches': live,
      'upcomingMatches': upcoming,
      'lastResult': lastResult,
      'standings': <Object>[],
      'rosterSize': 4,
      'forum': {'threadCount': threadCount, 'lastPostAt': testNow.subtract(const Duration(minutes: 30)).toIso8601String()},
    };

Map<String, Object?> userJson({
  String id = 'u-aficionada',
  String displayName = 'AficionadaRoja',
  String role = 'user',
  List<Map<String, Object?>> editorTeams = const [],
}) =>
    {
      'id': id,
      'email': '$id@viralsports.test',
      'displayName': displayName,
      'role': role,
      'createdAt': '2026-01-01T00:00:00.000Z',
      'editorTeams': editorTeams,
    };

AppUser fanUser() => AppUser.fromJson(userJson());

AppUser riberaEditor() => AppUser.fromJson(
      userJson(
        id: 'u-editora-ribera',
        displayName: 'EditoraRibera',
        editorTeams: [
          {'id': 't-ribera', 'name': 'Atlético Ribera', 'shortName': 'Ribera', 'sportId': 'futbol'},
        ],
      ),
    );

AppUser halconesEditor() => AppUser.fromJson(
      userJson(
        id: 'u-editor-halcones',
        displayName: 'EditorHalcones',
        editorTeams: [
          {'id': 't-halcones', 'name': 'Halcones de Austin', 'shortName': 'Halcones', 'sportId': 'baloncesto'},
        ],
      ),
    );

Map<String, Object?> threadJson({
  String id = 'th-normas',
  String teamId = 't-ribera',
  String title = 'Normas del foro del Ribera',
  bool pinned = false,
  int postCount = 2,
}) =>
    {
      'id': id,
      'teamId': teamId,
      'title': title,
      'pinned': pinned,
      'hidden': false,
      'postCount': postCount,
      'lastPostAt': testNow.subtract(const Duration(minutes: 30)).toIso8601String(),
      'createdAt': testNow.subtract(const Duration(days: 1)).toIso8601String(),
      'author': {'id': 'u-editora-ribera', 'displayName': 'EditoraRibera'},
    };

Map<String, Object?> postJson({
  String id = 'p-1',
  String threadId = 'th-normas',
  String body = 'Respeto ante todo.',
  String state = 'visible',
  String authorId = 'u-editora-ribera',
  String authorName = 'EditoraRibera',
  DateTime? createdAt,
  bool deletedAuthor = false,
}) {
  final created = createdAt ?? testNow.subtract(const Duration(hours: 2));
  return {
    'id': id,
    'threadId': threadId,
    'state': state,
    'body': body,
    'createdAt': created.toIso8601String(),
    'editedAt': null,
    'editableUntil': created.add(const Duration(minutes: 15)).toIso8601String(),
    'author': deletedAuthor ? null : {'id': authorId, 'displayName': authorName},
  };
}

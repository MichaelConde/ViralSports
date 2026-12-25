# ViralSports · Documento de continuidad

> Pega este archivo (o su ruta) al empezar una conversación nueva para retomar el proyecto sin perder contexto.
> Se actualiza en cada hito. **Última actualización: 2026-12-25, sesión 7.**
>
> **Lo último (sesión 7), ver 4.1.10:** LaLiga, Serie A y Ligue 1 activadas con football-data.org, sin equipos ni partidos repetidos.
> Backend **140 pruebas**; la app no se tocó (182). **Pendiente: el partido real en directo** (el 25-12 no había; el siguiente
> es Aston Villa-Leeds, 26-12 a las 12:30 UTC, 07:30 hora del PC del autor). Ojo: OpenLigaDB parece cargar tarde la Premier.
>
> **Lo último (sesión 6, segunda parte): datos reales, ver 4.1.9.** Con `encender.cmd -DatosReales` la app enseña 81 equipos
> reales, partidos de Premier, Champions, Europa League y Bundesliga (OpenLigaDB) y noticias de ESPN con autor y enlace.
> Backend **136 pruebas**, app **182**. Sin marcadores todavía: LaLiga, Serie A, Ligue 1, NBA, NFL, MLB y NHL.
>
> **Estado anterior en una línea:** backend terminado (**121 pruebas** en verde, sin cambios en la sesión 5). App Flutter:
> `flutter analyze` limpio, **180 pruebas** en verde, APK debug sin secretos (RNF-08) y los 5 recorridos Maestro en un
> emulador Android 16 (5/5 seguidos en 3 min 32 s con el APK final). Sesión 5: comprobado en el emulador el arreglo de la sesión caducada (dos defectos de
> `encender.cmd` lo tapaban, 4.1.6) y **revisión con TalkBack hecha** (4.1.7): con TalkBack no se podía abrir un partido ni
> usar «Seguir»; arreglado. **RNF-01 medido y cumplido** con k6 contra el compose de
> ensayo (sección 5). **Sesión 6, en el teléfono del autor (4.1.8):** RNF-03 cumple en uso normal (mediana 1,04 s, máximo
> 1,51 s), pero el primer arranque sin datos pasa a menudo de 3 s; los 5 recorridos pasan. TalkBack con
> gestos: el autor lo probó y dijo «todo bien». Falta: decidir sobre ese primer arranque, y un iPhone o Mac para iOS.

## 1. Qué es y qué se pidió

- App móvil compañera (iOS/Android) de noticias deportivas, **proyecto personal** basado en el documento del autor
  `ViralSports_arquitectura.pdf` (decisiones cerradas: Flutter, interfaz en español, API propia + worker,
  Postgres, SSE solo en la pantalla de partido, foros con editor por equipo, football-data.org gratis con clave solo en servidor).
- No se consulta ni se copia ViralSportsNews.net (bloqueado por defecto en `NEWS_BLOCKED_HOSTS`). Equipos y noticias de la
  semilla son **ficticios**.
- **Requisito del autor, recordado en la sesión 2:** "se están haciendo las APIs propias para poder consultar noticias de
  diferentes páginas". La app nunca llama a los medios: el worker los consulta (feed RSS/Atom o API con licencia), guarda
  según la licencia y la app lee nuestra API **mostrando siempre la fuente original**.
- Regla de derechos de autor (ADR-002): citar no da derecho a copiar. Tres niveles por fuente: `link_only` (titular, autor,
  fecha, enlace), `snippet` (+ extracto del propio feed, máx. 300 caracteres), `full_text` (solo con licencia explícita:
  `licenseName` + `licenseUrl`). Sin licencia de imágenes no hay foto. Sin términos revisados (`termsUrl` +
  `termsReviewedAt`) una fuente no se activa (lo impide la API y un CHECK en la base). Para "transcribir", un editor
  escribe una **nota propia** que cita y enlaza (`news.sourceName/sourceUrl`). Nunca se raspa HTML ni se usa WebView:
  "Leer en {medio}" abre el navegador del sistema.

## 2. Estructura del monorepo

```
backend/            API + worker (Node 22, TypeScript, Fastify 5, Postgres; PGlite para pruebas/desarrollo)  ← TERMINADO
  Dockerfile, ensayo.env, load/k6-rnf01.js                                             ← sesión 4
app/                Flutter (iOS/Android), test/ (180) y .maestro/ (5 recorridos)       ← pasa en emulador Android; falta iOS
docs/               CONTINUIDAD.md (este), ARQUITECTURA.md, ADR-002-noticias-externas.md
  historico/        noticias-externas/ (módulo ADR-002 de OTRA conversación, ya fusionado y portado) + README.md
docker-compose.yml  postgres 17 + api + worker (+ mock-provider en el perfil «ensayo»)
README.md           presentación y arranque
encender.cmd        backend + emulador + app; apagar.cmd lo apaga (scripts/viralsports.ps1)  ← sesión 4, ver 4.1.5
```
La carpeta `noticias-externas/` estaba en la raíz; **el autor decidió en la sesión 4 moverla a `docs/historico/`** (solo
referencia, no es código vivo). Las rutas `noticias-externas/…` que aparecen más abajo se refieren ahora a
`docs/historico/noticias-externas/…`.

## 3. Backend (terminado y verificado)

- `npm test` → **121 pruebas en verde** (14 archivos; 115 al cerrar la sesión 2, +5 de `config.test.ts` y +1 de `pglite-db.test.ts` en la sesión 4).
  `npx tsc --noEmit` limpio. Línea base antes de la fusión: 62.
- `node_modules` instalado en la sesión 2 (`npm install`). Dependencias nuevas: `he@2.0.0`, `robots-parser@3.1.2`, `@types/he`.

### Fusión ADR-002 hecha en la sesión 2
- Código en `backend/src/modules/external-news/`: `domain/` (types, policy, text, team-matcher con `nameVariants`),
  `fetch/` (PoliteFetcher: robots.txt, Crawl-delay, espaciado por host, GET condicional, tope de tamaño, claves
  redactadas), `adapters/` (feed RSS/Atom, Guardian), `ingest/ingest-service.ts`, `repo/` (article, source, TeamRepo),
  `http/` (schemas, serializer, routes), `index.ts` (`createNewsIngest`, `listExternalNews`, `latestExternalNews`, `readSecret`).
- Migración `migrations/002_external_news.sql`: borra las tablas antiguas de 001 y crea `team_aliases`, `news_sources`,
  `external_articles`, `external_article_teams`, `external_article_suppressions`, `news_source_polls` (nombres en plural).
- Eliminados: `src/news-sources/*`, `src/modules/external/*`, `test/unit/external-sources.test.ts`, y las rutas
  `/admin/news-sources` de `modules/admin/routes.ts`.
- Una sola instancia de `IngestService` por proceso (`main.ts` la pasa a `buildApp` como `deps.newsIngest` y al worker).
  El worker (`worker/worker.ts`) llama `news.pollDue(NEWS_SOURCES_PER_TICK)` y `purgeExpired()` una vez al día
  (`worker_jobs.name = 'external-retention'`).
- Config nueva (`src/config.ts`, `.env.example`): `NEWS_USER_AGENT` (en producción no puede contener `example.invalid`),
  `NEWS_BLOCKED_HOSTS` (lista), `APP_COMMERCIAL_MODE`, `NEWS_SOURCES_PER_TICK`, `GUARDIAN_API_KEY`, `MOCK_FEED_URL`.
  Desaparecen `FEED_USER_AGENT` y `FEEDS_PER_TICK`.
- Error nuevo `NOT_ACTIVATABLE` (422, `details.problems: string[]`).
- Semilla: alias de equipos, fuente ficticia **«Diario Ejemplo (ficticio)»** activa (`snippet`) + 3 piezas;
  `npm run mock:provider` sirve su feed (`/feeds/diario-ejemplo.xml`, con ETag) y un robots.txt.
  `npm run sources:import -- sources.example.json` importa BBC Sport y The Guardian **desactivadas** (falta revisar términos).
- Pruebas nuevas: `test/api/external-news.test.ts`, `test/unit/external-news-{text,policy,polite-fetcher,adapters,teams}.test.ts`,
  helper `test/external-news-helpers.ts`, fixtures `rss-sintetico.xml`, `atom-sintetico.xml`, `guardian-search-sintetico.json`.
  `createTestContext(overrides, { news: { fetcher, secret } })` inyecta un fetch falso (por defecto todo responde 404).
- **No hecho:** prueba de humo manual con semilla + servidor + proveedor simulado tras la fusión (las automáticas sí pasan).

### Cómo arrancarlo
```
cd backend && npm install && cp .env.example .env
npm run seed            # cuentas demo en scripts/seed.ts; contraseña = SEED_PASSWORD de .env
npm run mock:provider   # opcional: marcadores (FOOTBALL_DATA_BASE_URL=http://localhost:4010/v4) y feed ficticio
npm run dev             # http://localhost:3000/v1 (PGlite en ./.data/dev, worker integrado)
npm test
```
Cuentas demo: `admin@viralsports.test`, `editora.ribera@viralsports.test` (editora del Atlético Ribera),
`editor.halcones@viralsports.test`, `aficionada@viralsports.test`.

### Contrato de la API que consume la app (prefijo `/v1`, JSON, auth `Authorization: Bearer <token opaco>`)
Errores: `{ "error": { "code", "message", "details"? } }` + cabecera `Retry-After` en 429. Códigos (traducir con ARB):
`VALIDATION_FAILED, UNAUTHENTICATED, FORBIDDEN, FORBIDDEN_TEAM, NOT_FOUND, CONFLICT, EMAIL_TAKEN, DISPLAY_NAME_TAKEN,
INVALID_CREDENTIALS, INVALID_RESET_TOKEN, EDIT_WINDOW_EXPIRED, POST_TOO_SOON, POST_HOURLY_LIMIT, RATE_LIMITED,
PAYLOAD_TOO_LARGE, UNSUPPORTED_MEDIA, TOO_MANY_STREAMS, NOT_ACTIVATABLE, INTERNAL`.

- **Cuenta:** `POST /auth/register {email,password(≥10),displayName(3-30)}` → 201 `{token,user}`;
  `POST /auth/login {email,password}` → `{token,user}`; `POST /auth/logout` 204; `POST /auth/password/forgot {email}` →
  `{ok}` (el correo trae un código para pegar en la app); `POST /auth/password/reset {token,newPassword}` 204 (cierra
  todas las sesiones); `GET /me`; `PATCH /me {displayName}`; `DELETE /me {password}` 204 (anonimiza).
  `user`/`me` = `{id,email,displayName,role:'user'|'admin',createdAt,editorTeams:[{id,name,shortName,sportId}]}`.
- **Catálogo:** `GET /sports` → `{items:[{id,name,liveSource,teamCount}]}`; `GET /competitions?sport=`;
  `GET /teams?sport=&q=&limit=&offset=` → `{items:Team[],nextOffset}`; `Team = {id,sport:{id,name},name,shortName,slug,
  city,country,primaryColor,logoPath,hasLiveSource}`; `GET /teams/:idOrSlug` (ficha en 1 petición) →
  `{team,news:NewsCard[],external:ExternalArticle[],liveMatches,upcomingMatches,lastResult,standings:[{competition:{id,name},
  season,position,played,won,drawn,lost,pointsFor,pointsAgainst,points,form,source,updatedAt}],rosterSize,
  forum:{threadCount,lastPostAt}}`; `GET /teams/:id/roster` → `{items:[{id,name,position,shirtNumber,nationality,birthDate}]}`.
- **Inicio:** `GET /home?follow=id1,id2` (los seguidos viven en el teléfono) → `{followedNews,latestNews,followedExternal,
  latestExternal,matches}`. Sin seguidos, `matches` son los partidos en directo y, si no hay, los próximos (36 h);
  `latestExternal` alterna fuentes.
- **Noticias propias:** `GET /news?cursor=&limit=`, `GET /teams/:id/news` → `{items:NewsCard[],nextCursor}`;
  `NewsCard = {id,title,summary,coverImagePath,publishedAt,team:TeamRef,authorName,source:{name,url}|null}`;
  `GET /news/:id` → + `{body,status,relatedTeams,updatedAt}`; `POST /news {teamId,title(5-160),summary(≤300),body,
  coverImagePath?,relatedTeamIds[],sourceName?,sourceUrl? (juntos),status:'draft'|'published'}` (solo editor del equipo);
  `PATCH /news/:id`, `DELETE /news/:id`. `POST /uploads` multipart (editor/admin; JPEG/PNG/WebP ≤5 MB) → `{path:'/media/…'}`.
  Las rutas `/media/...` se sirven desde el mismo origen que la API (sin `/v1`).
- **Noticias externas (ADR-002):** `GET /external-news?team=<slug>&limit=&cursor=` → `{items,nextCursor}`;
  `GET /external-news/:id`; `GET /sources` → `{items:[{slug,name,homepageUrl,contentMode,licenseName,licenseUrl}],dataSources:DataSource[]}` (página
  «Fuentes y créditos», RF-24). Artículo: `{id,kind:'external',contentMode:'link_only'|'snippet'|'full_text',title,excerpt,
  body,author,imageUrl,language,publishedAt,originalUrl,source:{slug,name,homepageUrl},attribution:{text,licenseName,
  licenseUrl,modificationsAllowed},teams:[{id,slug,name}]}`. Editor: `DELETE /teams/:teamId/external-news/:articleId`
  (quitar etiqueta). Admin: `/admin/sources` (GET/POST), `PATCH /admin/sources/:id`, `POST …/takedown {reason}`,
  `POST …/poll` (429 si es pronto), `GET …/polls`, `POST /admin/external-news/:id/suppress {reason}`,
  `PUT /admin/teams/:id/aliases {aliases[]}`.
- **Partidos:** `GET /matches?from=ISO&to=ISO&sport=&team=` (día local en UTC, máx. 8 días) → `{items:MatchView[]}`;
  `GET /teams/:id/matches?scope=upcoming|past`; `GET /matches/:id` → MatchView; **SSE** `GET /matches/:id/stream`:
  `retry: 3000`, evento `snapshot` (MatchView) al conectar y `score` (MatchView) en cada cambio, latido `: ping` cada 15 s.
  `MatchView = {id,sport,competition|null,team1:TeamRef,team2:TeamRef,homeSide:1|2|null,kickoffAt,status:'scheduled'|'live'|
  'finished'|'postponed'|'cancelled',score1,score2,detail|null,source:'provider'|'editor',manualOverride,hasProvider,
  dataSource:DataSource|null,updatedAt,stale}`; `DataSource = {id,name,text,url,licenseName,licenseUrl}` (origen del marcador, se
  enseña siempre); `TeamRef = {id,name,shortName,slug,primaryColor,logoPath}`; `detail` fútbol = `{kind:'football',minute,
  injuryTime,period,halfTime,penalties,goals:[{minute,side,scorer,kind}]}` o manual `{kind:'manual',minute,period}`.
  Editor: `POST /matches {team1Id,team2Id,homeSide,kickoffAt,competitionId?}`, `PUT /matches/:id/score {status,score1,
  score2,minute?,period?}`, `DELETE /matches/:id/override`.
- **Foro:** `GET /teams/:id/forum/threads?cursor=` → `{pinned,items,nextCursor}`; hilo = `{id,teamId,title,pinned,hidden,
  postCount,lastPostAt,createdAt,author:{id,displayName}|null}` (null = «Usuario eliminado»);
  `POST /teams/:id/forum/threads {title(3-140),body}`; `GET /forum/threads/:id`; `GET /forum/threads/:id/posts?cursor=` →
  `{items:[{id,threadId,state:'visible'|'hidden'|'deleted',body,createdAt,editedAt,editableUntil,author}],nextCursor}`;
  `POST /forum/threads/:id/posts {body}`; `PATCH /forum/posts/:id {body}` (15 min, si no `EDIT_WINDOW_EXPIRED`);
  `DELETE /forum/posts/:id`; `POST /forum/posts/:id/report {reason:'spam'|'ofensivo'|'acoso'|'otro',note?}` 202;
  moderación (editor del equipo): `POST /forum/posts/:id/hide|restore`, `POST /forum/threads/:id/pin {pinned}|hide|restore`.
  Cupo: 1 mensaje cada 10 s (`POST_TOO_SOON`), 30/hora (`POST_HOURLY_LIMIT`).
- **Moderación:** `GET /moderation/reports?status=open|resolved&team=` → `{items:[{id,reason,note,createdAt,resolvedAt,
  resolution,reporterName,team,thread,post:{id,body,hidden,createdAt,authorName}}]}`; `POST /moderation/reports/:id/resolve
  {action:'hide'|'dismiss'}`.
- **Varios:** `GET /health`; `POST /telemetry/errors {platform:'android'|'ios'|'other',appVersion,message,stack?}` 202.

## 4.0 Estado de la app tras la sesión 3 (leer primero)

**Hecho y verificado:** `flutter analyze` → *No issues found*; `flutter test` → 1/1 (`test/app_smoke_test.dart`: arranca
sin cuenta, inicio en español con API simulada). No se ha compilado un APK ni probado en emulador.

**Archivos (`app/lib/`):** `main.dart` (restaura sesión y seguidos, `ProviderScope(retry: null)`), `app.dart`
(MaterialApp.router, aviso de sesión caducada), `l10n/app_es.arb` (todas las cadenas, incluidas las de ADR-002);
`core/`: `config.dart`, `json.dart` (lectura tipada, `strict-casts`), `api/` (`api_client.dart`, `decode.dart`,
`api_exception.dart` con NETWORK/TIMEOUT/BAD_RESPONSE, `token_holder.dart` con `SecureStore` y `MemorySecureStore`,
`sse.dart` con `SseParser` incremental y `openSse`), `cache/` (`cache_store.dart` con `MemoryCacheStore`,
`app_database.dart` drift sin codegen + `DriftCacheStore`, `cached.dart` con `cacheThenNetwork`), `errors/`
(`error_text.dart`, `error_reporter.dart`), `format/formatters.dart`, `theme/app_theme.dart`, `widgets/`
(`async_views.dart`, `banners.dart` OfflineBanner/StaleBanner, `time_ago.dart`, `team_avatar.dart`), `providers.dart`,
`router.dart` (`sessionRedirect` → `/entrar?desde=`). `features/`: `account/` (user, session_controller, ui: auth_screens,
account_screen, validators), `home/`, `team/` (models, providers, ui: teams, team, follow_button), `news/`, `external_news/`
(portado: data, repository con `ApiClient`, ui: card, article_screen + `ExternalArticleRoute`, source_attribution,
open_original, sources_screen; `TeamRef` externo renombrado a `ExternalTeamTag`), `match/` (models, match_format,
match_providers con `MatchController` SSE + backoff 1→30 s + caché, ui: match_tile, match_screen con
AppLifecycleListener y TickerMode, results_screen), `forum/` (models, providers: threads/thread/reports, ui: forum,
new_thread, thread), `editor/` (news_editor_screen con `imagePickerProvider` inyectable, moderation_screen).

**Plataformas:** Android `INTERNET` en main, cleartext SOLO en debug para 10.0.2.2/localhost
(`src/debug/res/xml/network_security_config.xml`), `<queries>` https y CustomTabs. iOS: `LSApplicationQueriesSchemes`
https, `NSAllowsLocalNetworking`, `NSPhotoLibraryUsageDescription`.

**Trampas encontradas:** `find.byTooltip` de flutter_test busca el `Tooltip` de `flutter/material` (no el de
material_ui): no usarlo. `DropdownButtonFormField` usa `initialValue` (`value` está deprecado). `RadioListTile.groupValue`
deprecado (se usan ChoiceChip). Se usan elementos nulos `?x` y entradas `'k': ?v` (Dart 3.8+).

**Cómo verlo en el emulador Android** (en tres terminales):
```
cd backend; npm run seed; npm run mock:provider      # semilla + marcadores y feed ficticios
cd backend; npm run dev                              # API en http://localhost:3000/v1
cd app; C:\Users\micha\develop\flutter\bin\flutter run --dart-define=API_ORIGIN=http://10.0.2.2:3000
```
(En iOS simulador: `API_ORIGIN=http://localhost:3000`.) Cuentas demo en la sección 3.

### 4.0.1 Sesión 4: batería de pruebas (HECHO)
`flutter test` → **180/180** en la sesión 5 (+4 de `widgets/talkback_test` y +1 de `match_format_test`, ver 4.1.7); 175 al cerrar la 4 (164 estable en dos pasadas, ~6 s; +6 de `maestro_selectors_test` y +2 de
`widgets/login_flow_test`, 4 de ellas al pasar Maestro en el emulador, ver 4.1.4; +2 de `api_client_test` y +1 de
`widgets/session_expired_test` por la sesión caducada, ver 4.1.5). Archivos:
- `test/helpers.dart`: `FakeApi` (rutas exactas `"GET /ruta"` sin `/v1`, `json/on/error/offline`, `called`, `lastBody`;
  `GET /home` vacío por defecto), `FakeSse` (cada conexión es un `StreamController`; manda `retry` y el `snapshot` al
  conectar como el backend; `offline`, `status` para 429, `send`, `dropLast`, `openCount`), `pumpApp(tester, api:, user:,
  location:, sse:, cache:, clock:, openUrl:, overrides:)` arranca la app real y hace `router.go(location)`,
  `wrapLocalized(widget)`, `scrollTo(tester, finder, delta:)`, `es` (ARB sin widgets), `testNow` = 17-12-2026 18:00 UTC
  y fixtures de la semilla (`matchJson`, `teamDetailJson`, `externalJson`, `threadJson`, `postJson`, `riberaEditor()`,
  `halconesEditor()`, `fanUser()`…).
- Unitarias: `core/sse_test` (parser + `openSse`), `core/formatters_test` (+ `AppConfig`), `core/cached_test`,
  `core/api_client_test` (decode, Retry-After, 401 UNAUTHENTICATED vs INVALID_CREDENTIALS, NETWORK/TIMEOUT, `errorText`
  de todos los códigos), `features/match/match_format_test`, `features/match/match_controller_test` (backoff, SSE, pausa,
  TOO_MANY_STREAMS → REST, copia, PUT score), `features/forum/forum_models_test`, `features/account/session_test`
  (sesión, `sessionRedirect`, validadores), `features/external_news/*` (portadas de `noticias-externas`, repositorio con
  `ApiClient` + `MockClient` → `/v1/external-news?limit=1&team=atletico-ribera`).
- Widgets con la app completa: `widgets/data_age_banners_test` (Stale/Offline en ficha y partido), `widgets/match_screen_test`
  (score en vivo, segundo plano cierra SSE, salir cierra SSE, «Reconectando…» + reintento a 1 s, corregir marcador solo
  editor del equipo, FORBIDDEN_TEAM), `widgets/forum_test` (sin «Nuevo hilo» sin sesión, responder, POST_TOO_SOON,
  ocultar como editor), `widgets/news_editor_test` (visitante → entrar, sin equipos → aviso, publicar, fuente nombre+enlace,
  subida de foto, editor de otro equipo), `widgets/navigation_test` (inicio → noticia → equipo, fuente citada, externa,
  «Fuentes y créditos», Resultados con rango UTC, seguir equipo → `?follow=`).
- **Cambio en `lib/core/api/sse.dart`:** al terminar el canal (`onDone`/error) ya no se espera
  `subscription.cancel()` de una suscripción acabada (`release()`); solo `shutdown()` (cancelación por la app) espera.
- **Trampas nuevas:** en `testWidgets` (tiempo falso) esperar el `cancel()` de una suscripción ya terminada no se
  resuelve nunca (futuro de la zona raíz). Las listas son perezosas: usar `scrollTo` antes de buscar algo de abajo.
  La tarjeta de noticia externa fusiona la semántica (InkWell): la atribución va dentro de su etiqueta (buscar con RegExp).
  `find.byType(PopupMenuButton<Object>)` no encuentra `PopupMenuButton<PostAction>`: buscar por predicado con `tooltip`.

### 4.1 Pendiente de la app
1. ~~Pruebas `flutter test`~~ (hecho en la sesión 4, ver 4.0.1). Diseño original:
   `SseParser` (trozos partidos, CRLF/CR, data multilínea, comentarios, retry), `formatters` (timeAgo, `localDayRangeUtc`,
   `scoreText`) y `match_format` (estados en español, minuto, descanso), `cacheThenNetwork` (copia + red, sin red con copia,
   sin red sin copia), `decodeResponse` (códigos, Retry-After, 401 `UNAUTHENTICATED` expira el token pero
   `INVALID_CREDENTIALS` no), `ForumPost.canAuthorChange` (15 min), `MatchController.backoff`; widgets: aviso de dato viejo
   (StaleBanner/OfflineBanner en ficha y partido), foro sin botón «Nuevo hilo» sin sesión, `/editor/noticia` solo con
   formulario para editor, y portar `noticias-externas/app/test/features/external_news/*` (el fixture ya está en
   `app/test/fixtures/external_news_page.json`; el test del repositorio debe usar `ExternalNewsRepository(ApiClient(...))`
   con `MockClient` y comprobar `/v1/external-news?limit=1&team=atletico-ribera`).
2. ~~`.maestro/` con los 5 recorridos~~ **Escritos en la sesión 4** (`app/.maestro/`, ver su README): `config.yaml`
   (orden 1→5, para al primer fallo), `01_inicio_equipo_noticia`, `02_resultados_partido_en_vivo`, `03_foro_sin_cuenta`,
   `04_entrar_y_responder`, `05_editor_publica_modera_corrige`, `subflows/entrar.yaml`, `scripts/marcador_ensayo.js`
   (el «ensayo»: la editora suma un gol por la API) y `scripts/rechazo_otro_editor.js` (Halcones → 403 FORBIDDEN_TEAM en
   marcador y noticia). Usan la semilla real y etiquetas de accesibilidad (regex: las filas tocables fusionan su texto).
   YAML validado con `package:yaml`; los dos JS se ejecutaron contra el backend real con un adaptador de `http` síncrono
   (correcto: SSE entregó `snapshot` 1-0 y `score` 2-0; ambos rechazos 403). **Pasan en el emulador** (ver 4.1.4).
   `test/widgets/maestro_selectors_test.dart` fija las etiquetas que usan.
   Cambio en la app: el menú de cada mensaje (y el del hilo) lleva `semanticLabel` en el icono, porque en Android el
   tooltip va a `tooltipText` y ni Maestro ni TalkBack lo toman como etiqueta.
3. ~~Compilar `flutter build apk --debug`~~ **Hecho en la sesión 4** (con permiso del autor para descargar el SDK):
   - **Android SDK en `C:\Users\micha\develop\android-sdk`** (2,8 GB): cmdline-tools 24.0 (`commandlinetools-win-17093898`,
     SHA-1 comprobada contra `repository2-3.xml`), platform-tools 37.0.3, `platforms;android-36` y `android-35` (esta la
     instaló Gradle sola), `build-tools;36.0.0`, `ndk;28.2.13676358`. `flutter config --android-sdk` apunta ahí (hecho en la
     terminal del autor; lo que esta app escribe en `%APPDATA%` solo lo ve ella, por eso `flutter config` desde el Bash del
     agente no basta). Flutter 3.50 pide compileSdk/targetSdk 36, minSdk 24, NDK 28.2.13676358; AGP 9.3.1, Kotlin 2.4.20.
   - **Trampa:** las cmdline-tools de 2026 traen la «Android CLI» (`cmdline-tools\latest\bin\android.exe`); `sdkmanager`
     está obsoleto y delega en ella, `--licenses` «ya no hace falta» y `flutter doctor --android-licenses` dice «Unable to
     locate Android SDK» hasta que hay `platform-tools`. Instalar: `android.exe --sdk=<ruta> sdk install platform-tools
     'platforms;android-36' 'build-tools;36.0.0' 'ndk;28.2.13676358'` (lo lanzó el autor en su terminal). La instalación
     dejó `licenses\android-sdk-license` sin preguntar nada, y con ese archivo Gradle aceptó e instaló Android 35.
   - `flutter build apk --debug --dart-define=API_ORIGIN=http://10.0.2.2:3000` → `app/build/app/outputs/flutter-apk/app-debug.apk`
     (176 MB, primera compilación 251 s). `aapt dump badging`: `dev.viralsports.viralsports` 0.1.0, sdkVersion 24,
     targetSdk 36, solo permiso `INTERNET`, ABIs arm64-v8a/armeabi-v7a/x86_64.
   - RNF-08: `FOOTBALL_DATA_TOKEN=token-de-ensayo-ficticio SEED_PASSWORD=demo-viralsports-2026 node scripts/scan-artifact.mjs
     ../app/build/app/outputs/flutter-apk/app-debug.apk` → ningún secreto (control positivo con un archivo que sí lo
     contiene → detectado, salida 1).
   - Instalado y probado en el emulador (4.1.4). Tras el arreglo del router se recompiló; `scan-artifact` repetido sobre el
     nuevo `app-debug.apk` y sobre `app-profile.apk` (33,5 MB): ningún secreto.
4. **Sesión 4: emulador y Maestro (HECHO, con permiso del autor para descargar la imagen de sistema y Maestro).**
   - Instalado en el SDK (desde la terminal del autor, `android.exe --sdk=… sdk install`): `emulator` 37.3.10 y
     `system-images;android-36;google_apis;x86_64` (r07). Aceleración: `emulator -accel-check` → WHPX usable (Ryzen 5 7600X,
     32 GB). AVD **`viralsports_api36`** (perfil `pixel_6`), creado con `avdmanager`, en `C:\Users\micha\.android\avd`.
   - **Maestro CLI 2.14.0 en `C:\Users\micha\develop\maestro`** (`bin\maestro.bat`; zip `cli-2.14.0` de GitHub, SHA-256
     `8ec4d45b…b96500` comprobada). Sin telemetría: `MAESTRO_CLI_NO_ANALYTICS=1` y
     `MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true`. Necesita `ANDROID_HOME` y `adb` en el PATH. Cómo pasarlo: ver
     `app/.maestro/README.md` (sección «En Windows»).
   - Arranque: `emulator -avd viralsports_api36 -no-snapshot-save -no-boot-anim -no-audio` (~65 s la primera vez);
     esperar `adb shell getprop sys.boot_completed` = 1 y quitar animaciones (`settings put global
     window_animation_scale 0`, ídem `transition_animation_scale` y `animator_duration_scale`).
   - **Resultado:** con base PGlite nueva + `npm run seed` + API en `:3000`, `maestro test .maestro/` → **5/5 en 3 min 29 s**
     (01: 17 s, 02: 12 s, 03: 21 s, 04: 47 s, 05: 1 min 53 s). Una pasada anterior se cortó en el 05 por un «device offline»
     pasajero de adb (no de la app): si pasa, volver a sembrar y repetir.
   - **Defectos de la app que salieron (arreglados, con prueba que fallaba antes):**
     1. La pantalla de noticia fundía título, autor, cuerpo, fuente y equipos en **un solo nodo** de accesibilidad (malo
        para TalkBack, RNF-12): `news_screen.dart` envuelve la columna en `Semantics(explicitChildNodes: true)`. Prueba en
        `maestro_selectors_test` (título como encabezado y cada bloque con su nodo).
     2. **Entrar desde la pestaña Cuenta dejaba encima un formulario de entrar vacío** (la sesión sí se abría): el router se
        refrescaba al cambiar la sesión y volvía a crear la página `/entrar` abierta con `push`, así que el formulario que
        acababa de entrar ya no estaba montado y no volvía atrás. `router.dart` solo refresca al **perder** la sesión (quien
        tiene sesión nunca es redirigido). Pruebas nuevas en `test/widgets/login_flow_test.dart` (desde Cuenta, y desde una
        ruta protegida con `?desde=`).
   - **Cambios en los recorridos:** en Android cada mensaje del foro se anuncia entero («autor\nhace X\ntexto») y la línea de
     estado del partido junta «Actualizado hace X» y «Actualización en directo»; los selectores de mensajes, estado, saludo
     de la cuenta, noticia publicada y aviso de moderación pasan a «contiene» (`".*texto.*"`; para los textos generados con
     `Date.now()` se arma la regex en `evalScript`). El marcador anunciado entero también se fija en `maestro_selectors_test`.
   - **RNF-03 orientativo** (build profile, no vale el debug): `flutter run --profile --trace-startup` →
     `timeToFirstFrameMicros` 687 933 (0,69 s); cinco `am start -S -W` en frío → TotalTime 814–942 ms. Es un emulador x86_64
     en un ordenador rápido: **no sustituye** la medición en un Android de gama media.
   - **Trampa:** `--trace-startup` deja el resultado en `app/build/start_up_info.json` e instala el APK profile, que
     reemplaza al debug en el emulador (mismo `applicationId`): reinstalar el debug antes de volver a pasar Maestro.
5. **Sesión 4: `encender.cmd` y `apagar.cmd` en la raíz (HECHO, a petición del autor).** Lógica en
   `scripts/viralsports.ps1` (`-Accion encender|apagar`, `-DatosDeEjemplo`); los `.cmd` lo lanzan con
   `-ExecutionPolicy Bypass` y se pueden abrir con doble clic. El `.ps1` va en UTF-8 **con BOM** (Windows PowerShell 5.1
   lee sin BOM como ANSI y rompe los acentos) y con CRLF.
   - encender: crea `backend\.env` desde `.env.example` si falta, siembra si no existe `backend\.data\dev`, arranca
     `npm run dev` en una ventana minimizada «ViralSports - backend» (PID + hora de inicio en `backend\.data\backend.pid`,
     para no matar otro proceso que herede el número), espera `/v1/health`, abre el emulador (su consola oculta; la
     ventana del teléfono, visible), espera `sys.boot_completed`, reinstala `app-debug.apk` si el SHA-256 del instalado
     es distinto (sesión 5) y abre la app. Lo encendido se respeta. apagar: `adb emu kill`, `adb kill-server` y `taskkill /T` del árbol
     del backend propio; si otro proceso usa el puerto 3000, solo avisa.
   - Probado: primera vez (crea `.env` y siembra), repetido con todo encendido, desde apagado (**14 s**, el emulador ya
     arranca rápido porque guarda su estado al cerrarse en ~20 s), `apagar` dos veces, y `-DatosDeEjemplo` (borra y
     siembra; con el backend encendido se niega). `npm test` del backend → 121.
   - **Defecto del backend que salió:** con el proyecto recién copiado no existe `backend\.data` y PGlite solo crea la
     última carpeta: `npm run seed` (y `npm run dev`) fallaban con ENOENT. `PgliteDb.create` hace `mkdirSync(recursive)`;
     prueba nueva `test/unit/pglite-db.test.ts`.
   - **Trampas:** en Windows, `localhost` prueba antes `::1` (el backend escucha en `0.0.0.0`, solo IPv4) y cada intento
     tarda ~2 s en fallar: la comprobación de salud usa `127.0.0.1`. El APK **profile** no puede hablar con el backend
     local (el permiso de HTTP sin cifrar a `10.0.2.2` está solo en `src/debug`); los dos salen `DEBUGGABLE` en
     `dumpsys`, por eso el script compara los archivos.
   - **Defecto de la app visto al probar (ARREGLADO a petición del autor):** si el token guardado ya no vale (sesión
     caducada a los `SESSION_TTL_DAYS` o base nueva), las rutas públicas responden 401 `UNAUTHENTICATED`; la app borraba
     la sesión, pero Inicio enseñaba la copia con «Sin conexión» hasta refrescar a mano. Ahora `ApiClient._send`, ante un
     `UNAUTHENTICATED` de una petición que llevaba token, cierra la sesión y la repite **una vez** con el token actual
     (ninguno): un 401 no hizo nada en el servidor, así que repetir es seguro, y en rutas que exigen sesión el segundo 401
     es el error que llega. El canal SSE (`ApiClient.stream` → `openSse(onUnauthenticated:)`) también cierra la sesión,
     para que la reconexión del partido vaya sin token (antes repetía el token viejo y se quedaba «Reconectando…»). La
     subida de fotos (multipart) no se repite: exige sesión. Pruebas: `api_client_test` (lectura pública se repite sin
     token; ruta con sesión: un solo reintento; SSE) y `widgets/session_expired_test` (Inicio con copia guardada y token
     rechazado → portada nueva, sin «Sin conexión», aviso «Tu sesión caducó»).
6. **Sesión 5: el arreglo de la sesión caducada, comprobado en el emulador (HECHO, 25-12-2026).** A la primera **falló**
   (aviso «Tu sesión caducó» y a la vez «Sin conexión»), por dos defectos de `encender.cmd`, no de la app:
   - **El APK nuevo no se instalaba:** se comparaban tamaños, y el de las 14:36 (sin el arreglo) y el de las 14:47 (con él)
     miden lo mismo, 176 333 619 bytes. Ahora se compara el SHA-256 (`sha256sum` en el emulador, `Get-FileHash` aquí).
   - **La app no arrancaba de cero:** el emulador restaura su instantánea con el proceso de la app vivo y la pantalla vieja,
     y `am start` solo la traía al frente. Si el script acaba de abrir el emulador usa `am start -S`; si ya estaba abierto,
     la app se queda como estaba.
   - Con el APK correcto: 4/4 arranques en frío con token rechazado → el backend ve `/home` 401 y después `/home` 200 sin
     token; portada nueva y nunca «Sin conexión»; el aviso se vio en 3 de 4 (en el otro no se capturó; dura 4 s y probablemente la captura llegó tarde).
     Prueba completa: con otro APK instalado (el profile) y la sesión abierta, `apagar` + `encender -DatosDeEjemplo` (19 s)
     reinstala el debug (mismo SHA-256) y la portada sale nueva y sin «Sin conexión».
   - **Trampa:** no encadenar `encender.cmd` con una tubería (`| Select …`): el emulador y el backend heredan la salida y la
     orden no termina hasta que se cierran.
7. **Sesión 5: revisión con TalkBack de las pantallas de los 5 recorridos (HECHA en el emulador, RNF-12).** TalkBack
   16.0.0.738667889 ya viene en la imagen `google_apis`: sin descargas. Se recorrió elemento a elemento y se activó con
   el propio TalkBack: Inicio, Resultados, partido, equipos, ficha, noticia, foro e hilo (con y sin sesión), entrar, cuenta,
   editor de noticia, moderación (vacía) y corregir marcador. Se inició sesión solo con TalkBack.
   - **Arreglado (pruebas que fallaban antes, `test/widgets/talkback_test.dart`):**
     1. **No se podía abrir un partido ni activar «Seguir».** `Semantics(excludeSemantics: true)` borra también la acción del
        `InkWell`/botón de dentro. `MatchTile` y `FollowButton` llevan ahora su propio `onTap`. Maestro no lo veía porque
        toca por coordenadas. **Regla:** `excludeSemantics` sobre algo tocable exige `onTap` en ese mismo `Semantics`.
     2. En la ficha, el nombre del equipo y «Seguir» eran un solo elemento: `FollowButton` es `container: true`.
     3. Partido sin empezar: decía «A sin marcador, B . Programado», sin la hora. Ahora «A contra B. Programado, 18:30» (y con
        el día en la pantalla del partido): `matchNoScoreSemantics` sustituye a `matchNoScore`.
     4. Las tarjetas de noticia, propia y externa, no se anunciaban como botón.
   - Comprobado de nuevo con TalkBack en el APK final: partido, lista de equipos, ficha y tarjetas. La frase de los partidos
     programados y el gesto de activar «Seguir» quedan cubiertos por las pruebas, no se repitieron con TalkBack.
   - **Menor, sin tocar:** «Fuente de la noticia: Fuente: …» repite la palabra (lo fijan pruebas y Maestro); TalkBack no dijo
     «encabezado» en el título de la noticia aunque la marca está puesta; con el teléfono en inglés lee el español con voz
     inglesa. No revisado: noticia externa, «Fuentes y créditos», la cola de moderación con reportes, registro y recuperar.
     Se hizo con teclado, no con gestos en un teléfono real, y sin VoiceOver.
   - **Cómo repetirlo:** `adb root`; TalkBack con `pref_log_level` = 2 en sus preferencias escribe en logcat lo que dice
     (`action=SPEAK text="…"`). `adb shell input` no llega a TalkBack; sí `sendevent` en `/dev/input/event1` (Alt 56 +
     derecha 106 = siguiente, + izquierda 105 = anterior, + Intro 28 = activar).
   - **Trampa de Maestro:** el tutorial de lápiz de Gboard tapó la pantalla en el recorrido 04; se evita con `adb shell
     settings put secure stylus_handwriting_enabled 0` (añadido al README de `.maestro`).

8. **Sesión 6: teléfono real del autor (25-12-2026).** Tecno LG6n (Pova Neo 2), Android 12 (API 31, parche 09-2024), 4 GB de RAM
   (3,8 GB visibles, ~1 GB libre), MediaTek Helio G85 (MT6769V/CZ, 2×A75 a 2,0 GHz + 6×A55 a 1,8 GHz), 720×1640. Sirve
   como gama media para RNF-03, en su parte modesta: si cumple aquí, un gama media más nuevo debería ir igual o mejor.
   - **RNF-03, build profile:** 10 `am start -S -W` → 1514, 1040, 1027, 1035, 1147, 1111, 1077, 1032, 1039, 1048 ms: **mediana
     1044, máximo 1514** (límite 3000). `--trace-startup`: primer fotograma 1,25 s. `-S` mata el proceso, pero el código
     puede seguir en la memoria caché del sistema: tras reiniciar el teléfono puede tardar más (no medido).
   - **Primer arranque sin datos (recién instalada o con los datos borrados): 4563, 4301, 3019, 2922, 4593, 3462, 2809 y
     1987 ms**, 5 de 8 por encima de 3 s. Causa **sin demostrar**; sospecha: `main()` espera al almacén cifrado (crea
     su clave) y a SQLite (crea las tablas) antes de `runApp`. Pendiente de decidir si se arregla (pintar antes de esperar).
   - El profile no puede usar HTTP, y **no afecta a la medida**: `/home` se pide después del primer fotograma. No se midió
     cuánto tardan en verse las noticias.
   - **Recorridos, con `app-debug.apk` a `http://localhost:3000` y `adb reverse`:** 01-04 seguidos con datos limpios (35, 26, 43
     y 99 s). En el 05 se cayó el auxiliar de Maestro (`DeviceServerDiedException`) mientras Android cerraba apps por
     falta de memoria; ViralSports siguió viva. Repetido solo el 05 sobre la misma base: pasa. No hubo un 5/5 en una sola orden.
   - **Trampa:** con cuenta de Google sale «¿Guardar contraseña en Google?» tras entrar y tapa la barra de pestañas. En el primer
     intento el toque a «Equipos» cayó en «NUNCA» (no se guardó nada). `subflows/entrar.yaml` lo cierra ahora con «atrás».
   - Se usó una base temporal (`DATABASE_URL=pglite://<ruta>`), sin tocar `backend\.data\dev`. Maestro desinstala sus apps al
     acabar, pero deja una entrada en `secure/input_methods_subtype_history` (restaurada). No se cambió ningún otro ajuste.
   - **TalkBack con gestos (lo probó el autor):** lista de 4 puntos (abrir un partido, «Seguir», una noticia y el foro); su
     respuesta: «todo bien», sin más detalle.
   - **Cómo quedó el teléfono:** solo ViralSports añadida (debug, apunta a `localhost:3000`: sin `adb reverse` y backend no
     carga datos). `adb reverse` quitado. La depuración por USB la desactiva el autor.
   - APK del emulador recompilado con `10.0.2.2`: mismo SHA-256 que antes (`8929b4ef…`) y sin secretos.

## 4. App Flutter (diseño original; ya implementado salvo lo de 4.1)

**Hecho:** `app/pubspec.yaml` (en la sesión 2 se quitaron `drift_dev` y `build_runner`: la caché usará SQL escrito a mano),
`app/analysis_options.yaml` (lints estrictos: `strict-casts`, `strict-raw-types`, `require_trailing_commas`,
`prefer_single_quotes`…), `app/l10n.yaml`. `flutter pub get` funciona.

**Flutter SDK:** instalado en `C:\Users\micha\develop\flutter` (3.50.3, Dart 3.14.3) pero **no está en el PATH**.
En Bash: `export PATH="/c/Users/micha/develop/flutter/bin:$PATH"`; en PowerShell: `$env:Path = "C:\Users\micha\develop\flutter\bin;$env:Path"`.

**Primeros pasos pendientes:**
1. Crear `app/lib/l10n/app_es.arb` (sin él, `pub get` avisa de que falta `arb-dir`). Locale única `es`.
2. Generar carpetas de plataforma: `flutter create --platforms=android,ios --org dev.viralsports --project-name viralsports .`
   dentro de `app/` (no pisa archivos existentes; borrar el `test/widget_test.dart` que genera). Después: permiso
   `INTERNET`, cleartext solo para `10.0.2.2`/`localhost` en debug, `<queries>` para intents https (url_launcher) en
   Android; `LSApplicationQueriesSchemes` https en iOS.
3. URL de la API por `--dart-define=API_ORIGIN=http://10.0.2.2:3000` (emulador Android); API = origen + `/v1`, imágenes = origen + `logoPath`/`coverImagePath`.

**Versiones resueltas y APIs comprobadas en la caché de pub (sesión 2), no escribir APIs de memoria:**
- material_ui 1.14.0 · flutter_riverpod/riverpod 3.5.0 · go_router 18.2.1 · drift 2.36.0 · drift_flutter 0.3.1 ·
  sqlite3 3.9.3 (sqlite3_flutter_libs 0.6.0+eol) · flutter_secure_storage 11.2.0 · http 1.7.0 · url_launcher 6.3.3 ·
  image_picker 1.2.4 · intl 0.20.3.
- `package:flutter/material.dart` está `@Deprecated` ("Use package:material_ui/material_ui.dart instead… after v3.47.0").
  Usar `import 'package:material_ui/material_ui.dart';` (reexporta `widgets.dart` y `GlobalMaterialLocalizations`).
  Usar `AppLocalizations.localizationsDelegates`/`supportedLocales` generados; no importar `flutter_localizations` a mano.
  gen-l10n → `import 'package:viralsports/l10n/app_localizations.dart';`
- Riverpod 3.5: `AsyncValue` es `sealed` (`AsyncData`, `AsyncLoading`, `AsyncError`); `.value` nullable, `requireValue`,
  `hasValue`, `isLoading`, `hasError`, `error`, `when(data:, error:, loading:)`, `whenOrNull`, `maybeWhen`, `whenData`.
  No existe `valueOrNull`. `Ref.mounted`. `ProviderScope(retry: (int count, Object error) => Duration?)`.
  `Notifier`, `AsyncNotifier`; family con argumento por constructor:
  `NotifierProvider.autoDispose.family<C, S, String>(C.new)`.
- go_router 18.2.1: `StatefulShellRoute.indexedStack`, `context.go/push`, `state.pathParameters`, `state.uri.queryParameters`; URLs sensibles a mayúsculas.
- drift 2.36 sin codegen: `class AppDatabase extends GeneratedDatabase { AppDatabase(super.executor); allTables => const [];
  schemaVersion => 1; migration => MigrationStrategy(onCreate: (m) async => customStatement('CREATE TABLE …')) }`;
  `customSelect(sql, variables: [Variable.withString(x)], readsFrom: {})`, `customStatement(sql, [args])`,
  `customUpdate`, `customInsert`. drift_flutter: `driftDatabase({required String name, DriftWebOptions? web,
  DriftNativeOptions? native})` devuelve `DatabaseConnection`. En pruebas, **no depender de sqlite nativo**: interfaz
  `CacheStore` con implementación en memoria para tests y otra drift para la app.
- flutter_secure_storage 11.2: `read/write/delete(key:)`.

**Diseño decidido (pendiente de escribir):**
- Estructura `lib/`: `main.dart`, `app.dart`, `l10n/app_es.arb`, `core/` (config, `api/api_client.dart`, `api/token_holder.dart`,
  `api/sse.dart`, `cache/` (CacheStore, AppDatabase drift, `Cached<T>` y `cacheThenNetwork`), `errors/` (ErrorReporter,
  texto de error por código), `format/`, `theme/`, `router.dart`, `providers.dart`, `widgets/`), `features/` (`home`, `team`,
  `news`, `external_news`, `match`, `forum`, `account`, `editor`).
- `ApiClient`: timeouts 10 s lectura / 12 s escritura; errores → `ApiException(code, status, retryAfter)`; red/timeout →
  códigos propios (`NETWORK`, `TIMEOUT`) traducidos por ARB; 401 con token → limpia la sesión vía `TokenHolder`
  (rompe el ciclo sesión↔API). Token en `flutter_secure_storage`.
- `openSse()` con `StreamController`: al cancelar cierra el `http.Client` al instante (RNF-07); `SseParser` incremental
  probado aparte (event/data multilínea/id/retry/comentarios/CRLF).
- Caché "primero caché, luego red": `Stream<Cached<T>>` (`data`, `savedAt`, `fromCache`, `networkError`), banner
  "Sin conexión · datos de hace X". Tablas: `cached_responses(key, json, saved_at)`, `followed_teams(id, name, short_name,
  slug, primary_color, sport_id)`. Los seguidos se mandan a `/home?follow=`.
- `ErrorReporter` → `POST /v1/telemetry/errors` (FlutterError.onError + PlatformDispatcher.onError, tope por sesión).
- Partido: `MatchController` (Notifier family) = snapshot REST + SSE; la pantalla usa `AppLifecycleListener` para cerrar
  SSE en segundo plano y reabrir al volver; reconexión con backoff (1→30 s); etiqueta "actualizado hace X" que se refresca
  sola; aviso si `stale`. Editor del equipo: corregir marcador (`PUT /matches/:id/score`).
- **Noticias externas en la app:** portar `noticias-externas/app/lib/features/external_news/` (modelo `ExternalArticle`,
  `ExternalNewsCard` con etiqueta «Medio externo», nombre del medio, atribución, extracto y botón "Leer en {medio}";
  `ExternalArticleScreen` con aviso de extracto / solo titular / idioma original sin traducir / licencia;
  `SourceAttribution` con semántica para lector de pantalla; `openOriginal` = `LaunchMode.inAppBrowserView` y si falla
  `externalApplication`, nunca WebView) + sus pruebas y `test/fixtures/external_news_page.json`. Adaptar: import de
  `material_ui`, usar `ApiClient` en vez de su repositorio propio, rutas de go_router. Sus cadenas ARB (`externalBadge`,
  `externalReadOn`, `externalReadFullOn`, `externalAttributionSemantics`, `externalPublishedAt`, `externalOriginalLanguage`,
  `externalExcerptNotice`, `externalLinkOnlyNotice`, `externalOpenError`) van en `app_es.arb`. Tocar una tarjeta abre la
  lectura si hay extracto o licencia; si solo hay titular, abre la web del medio (RF-22). Añadir pantalla «Fuentes y créditos» (`GET /v1/sources`).
- Tema propio: azul marino `#0C1F3A`, naranja `#E0662B`, rojo directo `#D62839`; estados con texto + icono (RNF-12).
- Rutas: shell con barra inferior `/` inicio, `/resultados`, `/equipos`, `/cuenta`; además `/equipo/:id` (id o slug),
  `/equipo/:id/foro`, `/equipo/:id/foro/nuevo`, `/noticia/:id`, `/externa/:id`, `/fuentes`, `/partido/:id`, `/hilo/:id`,
  `/editor/noticia`, `/moderacion`, `/entrar`, `/registro`, `/recuperar` (acepta `?token=`; el correo trae un código para pegar).
- Pruebas `flutter test`: parser SSE, formato, caché primero-luego-red, widgets (aviso de dato viejo, foro sin botón publicar
  sin sesión, formulario de noticia solo para editor, tarjeta/lectura de noticia externa). `.maestro/` con los 5 recorridos.

9. **Sesión 6, segunda parte: datos reales (25-12-2026).** El autor pidió que la API propia recogiera información de los equipos
   importantes, diciendo siempre de dónde sale. La semilla ficticia se conserva para pruebas y Maestro.
   - **Uso:** `encender.cmd -DatosReales` (base aparte, `backend\.data\real`). La primera vez enseña los enlaces a los términos y
     exige escribir SI: **aceptarlos es cosa del autor, no de Claude**. Por debajo: `npm run real` (deja todo apagado) o
     `scripts/real-data.ts --acepto-terminos`. Hay que poner `-DatosReales` cada vez; sin él vuelve la base de ejemplo.
   - **Catálogo** `backend/scripts/real-catalog.ts`: 81 equipos (39 de fútbol, 14 NBA, 12 NFL, 8 MLB, 8 NHL), sin escudos ni logos.
     Los demás clubes los crea el calendario de OpenLigaDB, con su nombre alemán.
   - **Marcadores, OpenLigaDB** (`src/provider/openligadb/`, `src/worker/openliga-step.ts`): sin clave, ODbL 1.0, atribución
     obligatoria. Ligas `pl`, `ucl`, `uel2026` y `bl1`. En directo pregunta `getlastchangedate` por jornada en cada tick y solo
     baja la jornada si cambió; temporada cada 12 h, clasificación cada 6 h; espera creciente ante 429, 5xx o red caída.
     No da el minuto ni dice «en juego»: se deduce de la hora (3 h desde el inicio). Lo cargan voluntarios: puede ir con
     retraso o quedarse sin cerrar (el Chelsea del 21-12 seguía sin resultado el 25-12; se deja «programado», no se inventa).
     El código `uel2026` lleva el año: cambiarlo en julio.
   - **Migración 003**, `team_provider_refs`: une los números de cada proveedor con un equipo (OpenLigaDB usa a veces dos).
     Un equipo del catálogo con el mismo nombre o alias se enlaza solo, también con football-data.org.
   - **Noticias, ESPN.com** (5 feeds en inglés): sus normas prohíben cambiar titular, resumen o enlace. `adapterConfig.verbatim`: el
     extracto entra entero o no entra, y la app ya no lo corta con «…». `adapterConfig.sport` limita el etiquetado a su deporte.
   - **ESPN Deportes (español):** creada pero apagada. La página de permisos nombra los feeds de espn.com y no ese. Falta que
     ESPN lo confirme.
   - **Fuentes descartadas:** BBC, The Guardian y Marca (términos), openfootball (sin resultados desde septiembre),
     TheSportsDB (plan gratuito solo para desarrollo, 1-3 partidos por consulta y corte 429; publicar exige Premium).
   - **App:** origen del marcador en la pantalla de partido, proveedores en «Fuentes y créditos», día junto a la hora en Inicio y en
     la ficha, y «Próximos partidos» en Inicio cuando no hay nada en directo.
   - **Visto en el emulador con datos reales:** inicio, equipos, ficha del Arsenal, Arsenal 3-2 Manchester United con goles y origen, y
     créditos. **No visto:** un partido real en directo (el 25-12 no había); ese camino está cubierto con pruebas simuladas.
   - **Límite conocido:** el etiquetado es por nombre: una noticia del Arsenal femenino sale en la ficha del Arsenal.
   - **Trampa:** en PowerShell, `npm run x -- --opcion` pierde el `--`; por eso el script llama a `node` directamente.
   - **Recorridos Maestro** repetidos en el emulador con la semilla ficticia tras estos cambios: 5/5 en 3 min 56 s. APK sin secretos.

10. **Sesión 7: LaLiga, Serie A y Ligue 1 (25-12-2026).** El autor puso `FOOTBALL_DATA_TOKEN` en `backend/.env`; funciona.
   - **Un solo equipo por club:** `real-catalog.ts` lleva ahora `fd` (número en football-data.org) además de `ol`. Seis clubes nuevos
     que están en los dos proveedores (Celta, Como, Lens, Lille, Lyon y Rennes): 87 equipos. Red de seguridad en
     `football-ingest.ts`: un equipo creado por un proveedor se enlaza por nombre con el que creó el otro.
   - **Cada competición, de un solo proveedor** (una prueba lo vigila). PD, SA y FL1 solo se encienden si hay clave.
   - **Temporada completa** una vez al día (`season:<código>`): la ventana de ayer a +7 días daba 0 partidos en el parón navideño.
   - **Partidos sin hora:** football-data.org los da como `SCHEDULED` a las 00:00 UTC (498 el 25-12). No se guardan hasta que se fije la
     hora; la app habría enseñado una hora y a veces un día falsos.
   - **Comprobado** con datos reales en base temporal, cargando primero uno u otro proveedor: 0 partidos repetidos y 19 clubes en
     competiciones de ambos, una vez cada uno. Visto en el emulador: ficha del Celta (LaLiga + Europa League) y su partido con el
     origen. En esa prueba OpenLigaDB se cargó desde ficheros y ESPN estaba apagado (el SI es del autor).
   - **Sin comprobar:** el directo de football-data.org (las tres ligas vuelven el 2-1-2027; el plan gratuito va con retraso) y
     `encender.cmd -DatosReales` de principio a fin tras estos cambios: `backend\.data\real` aún no existe.
   - Si se añade la clave cuando `backend\.data\real.listo` ya existe, hay que borrar esa marca para que se activen las tres ligas.
   - **Directo de la Premier, en duda:** el Chelsea-Aston Villa del 21-12 seguía sin tocar en OpenLigaDB desde octubre, y los
     otros nueve de esa jornada llevan última edición del 21-12 por la tarde, a veces dos días después (es la última edición: no
     prueba que no hubiera carga en directo). En Bundesliga y Champions, casi siempre la misma noche.
   - **Defecto conocido, sin tocar:** `openligadb/mapper.ts` deduce «En directo» por la hora y pone 0-0 aunque nadie haya cargado nada: un
     partido sin datos sale como 0-0 en directo durante 3 h. Alternativa a decidir por el autor: pasar la Premier a football-data.org (`PL`).
   - **Comparación de fuentes, decidida por el autor («Comparar mañana»):** `backend/scripts/compare-live.ts` consulta cada minuto
     OpenLigaDB, football-data.org (`PL`) y, si está encendido, el backend local; solo lee y apunta cada cambio con su hora en
     `backend\.data\comparacion-2026-12-26.jsonl`. Ensayado con la jornada del 20-12. **Parado el 25-12 y sin relanzar**
     (ventana prevista: 12:20 a 17:30 UTC del 26-12). Para lanzarlo, desde `backend`: `node --env-file=.env --import tsx scripts/compare-live.ts
     2026-12-26 2026-12-26T12:20:00Z 2026-12-26T17:30:00Z .data/comparacion-2026-12-26.jsonl`.

11. **Sesión 7: teléfono y GitHub (25-12-2026).**
   - **Teléfono del autor:** instalado encima, sin borrar datos, un APK debug con `API_ORIGIN=http://localhost:3000`
     (`app/build/telefono/viralsports-telefono.apk`, SHA-256 `b698ed86…`, sin secretos). Comprobado con una base temporal de
     ejemplo: la portada carga. El arranque en debug es lento (7,4 s el segundo); no sirve para medir RNF-03.
   - **Para verla con datos:** backend encendido, cable USB y `adb -s <serie> reverse tcp:3000 tcp:3000` (se pierde al desconectar
     o con `apagar.cmd`). Sin eso, la app abre pero no carga nada nuevo. Las ligas nuevas llegan del servidor, no del APK.
   - **Git:** repo en la raíz, rama `main`, remoto `github.com/MichaelConde/ViralSports`, creado **privado**; hacerlo público lo decide el
     autor. Los commits usan el correo noreply de GitHub (ajuste local del repo). `.gitignore` deja fuera `.env`, `backend/.data`,
     `uploads` y compilados; antes de subir se comprobó que la clave no está en ningún archivo incluido.

## 5. Resto pendiente

- **Partido real en directo (4.1.10):** paso a «En directo», goles sin recargar, retraso y «Final». Decidir la fuente de la Premier.
- ~~LaLiga, Serie A y Ligue 1~~ **Hecho en la sesión 7 (4.1.10).** NBA, NFL, MLB y NHL: no se encontró fuente
  gratuita apta para publicar.

- ~~`docs/ARQUITECTURA.md`~~ **Hecho en la sesión 4**: decisiones, vista general y despliegue en mermaid, stack, ER
  (001 + 002) con restricciones, rutas por área, matriz RF-01..24 y RNF-01..17 → implementación → prueba (con lo que
  falta verificar en aparato), los cinco recorridos, resumen de ADR-002, despliegue y riesgos. La tabla de RNF del PDF del
  autor se recuperó de la transcripción de la sesión 1 (RNF-01 carga, 02 SSE < 2 s, 03 arranque < 3 s, 04 proveedor caído,
  05 cupo, 06 sin red, 07 SSE solo en primer plano, 08 clave, 09 permisos, 10 cupo foro, 11 texto plano, 12 accesibilidad,
  13 plataformas iOS actual+anterior / Android 8+, 14 errores de la app). Los mermaid no se han renderizado (no hay CLI).
- ~~Copiar ADR-002 a `docs/`~~ **Hecho en la sesión 4**: `docs/ADR-002-noticias-externas.md`, estado «aceptada», con
  `/v1/sources` → `{items}`, errores `{error:{code,…}}` y 422 `NOT_ACTIVATABLE` (`details.problems`), desetiquetar en
  `/v1/teams/:teamId/external-news/:articleId`, alias `PUT /v1/admin/teams/:id/aliases`, tablas en plural
  (`external_article_suppressions`…), sesiones opacas (sin JWT), nombres reales de pruebas y ejemplo con la fuente ficticia.
- ~~`README.md` raíz~~ **Hecho en la sesión 4** (arranque sin y con Docker, ensayo, app, tabla de pruebas y su estado).
- ~~Prueba de humo manual del backend tras la fusión~~ **Hecha en la sesión 4** (base PGlite temporal, semilla,
  `mock:provider`, `src/main.ts`): `/v1/health` ok; el worker sondeó el feed ficticio al arrancar (robots + feed, 2 piezas
  nuevas, `outcome: ok`); `/v1/external-news` con 5 piezas `snippet`, sin cuerpo ni imagen y con atribución;
  `?team=atletico-ribera` etiqueta por alias; `/v1/sources` y `/v1/home?follow=` correctos; SSE de partido correcto.
- ~~`docker-compose.yml` y `backend/Dockerfile`~~ **Hechos en la sesión 4.** `backend/Dockerfile`: una imagen multietapa
  (node:22-bookworm-slim, `npm ci --omit=dev`, usuario `node`) para API (`node dist/src/main.js`), worker
  (`dist/src/worker-main.js`), proveedor simulado (`dist/scripts/mock-provider.js`) y semilla (`dist/scripts/seed.js`);
  lleva `migrations/` y `test/fixtures/`. `docker-compose.yml` (raíz): `db` postgres:17 con healthcheck y sin puerto
  publicado, `api` (puerto `${API_PORT:-3000}`, healthcheck con `fetch` de Node, volumen `uploads`), `worker` (espera a la
  API sana: un solo proceso migra) y `mock-provider` en el perfil `ensayo`. Las claves solo llegan por el archivo de entorno
  `${VIRALSPORTS_ENV_FILE:-./backend/.env}` (opcional); el compose solo fija `DATABASE_URL`, `UPLOAD_DIR`, `HOST`, `PORT`.
  `backend/ensayo.env` (ficticio, va al repo): proveedor `http://mock-provider:4010/v4`, token ficticio, `MOCK_FEED_URL`,
  `SEED_PASSWORD`, tick 15 s, `RATE_LIMIT_PER_MINUTE=3000`. Validado con `docker compose config` (normal y `--profile
  ensayo`). **No se ha construido ni levantado** (bajar `node:22-bookworm-slim` y `postgres:17` es una descarga: pedir permiso).
  Arreglos que salieron al preparar Docker: `migrate.ts` y `mock-provider.ts` buscan `migrations/` y `test/fixtures/` también
  desde `dist/` (probado con `npm run build` + `node dist/...`); `loadConfig` trata `CLAVE=` vacía como no definida (antes
  `FOOTBALL_DATA_TOKEN=` del `.env.example` rompía el arranque); `createLogger` solo usa `pino-pretty` si está instalado
  (la imagen no trae dependencias de desarrollo); nueva variable `RATE_LIMIT_PER_MINUTE` (por defecto 600, como antes).
  Prueba nueva `test/unit/config.test.ts` (5 casos: `.env.example` y `ensayo.env` válidos, vacías = por defecto, clave corta
  falla sin mostrar el valor, exigencias de producción).
- ~~`backend/load/k6-rnf01.js`~~ **Hecho en la sesión 4**: `constant-arrival-rate` 20 rps × 10 min (`-e RATE`, `-e DURATION`,
  `-e BASE_URL`), mitad ficha `GET /v1/teams/:slug` y mitad listados (tablero del día `/matches?from&to`, `/news`,
  `/teams?sport`, `/teams?q`); umbrales `p(95)<800` por etiqueta `pantalla:ficha|listado`, `http_req_failed<1%`,
  `checks>99%`. `setup()` comprueba salud y semilla. En la sesión 4 se validó con un adaptador de `k6/http`
  sobre `curl` contra el backend real con semilla (120 iteraciones, todas 200, 360/360 comprobaciones); la medición real
  se hizo en la sesión 5 (punto siguiente).
- **Compose de ensayo y RNF-01 (HECHO en la sesión 5, con permiso del autor para las descargas).** `docker compose
  --profile ensayo up -d --build` construye y levanta a la primera (29 s con las imágenes base ya bajadas); los cuatro
  servicios en marcha, el worker consultó el feed ficticio (`ok`, 2 piezas) y las externas salen con fuente y enlace.
  **k6, 20 rps × 10 min: p95 7,46 ms en ficha y 6,52 ms en listados** (límite 800), p99 8,73 ms, máximo 64,56 ms,
  12 003 peticiones, 0 fallos, 0 iteraciones perdidas, 36 000/36 000 comprobaciones.
  - **Alcance:** k6, API y Postgres en el mismo ordenador (Ryzen 5 7600X), sin red real y con la base pequeña de la semilla
    (8 equipos). Demuestra que el código cumple con margen, no lo que dará un servidor modesto con datos de verdad.
  - k6 2.4.0 en `C:\Users\micha\develop\k6\k6-v2.4.0-windows-amd64\k6.exe` (SHA-256 comprobada). Se usó
    `K6_NO_USAGE_REPORT=true` y `-e BASE_URL=http://127.0.0.1:3000`.
  - **Trampa:** Docker Desktop no arranca si lo lanza la app de Claude (falla con `sailor-ingest.sock`: «El sistema no tiene
    acceso al archivo»); abierto por el autor o desde su Terminal, arranca. No usar «Reset to factory defaults»: borra datos
    de otros proyectos.
  - El compose y `encender.cmd` usan el puerto 3000: apagar uno antes de encender el otro (`docker compose --profile ensayo
    down`; conserva los volúmenes `viralsports_pgdata` y `viralsports_uploads`).
- ~~Decidir qué hacer con `noticias-externas/`~~ **Movida a `docs/historico/noticias-externas/`** por decisión del autor
  (sesión 4), con `docs/historico/README.md` que explica en qué difiere de lo fusionado.
- **Verificación que requiere descargas o aparatos (pedir permiso antes de descargar):** Mac para iOS. Hecho con permiso: Android SDK (4.1.3), emulador + Maestro con los 5 recorridos (4.1.4).
  Revisión con TalkBack hecha en la sesión 5 (4.1.7). Teléfono Android hecho en la sesión 6 (4.1.8). Queda en aparato: recorridos
  en un iPhone (RNF-13).

## 6. Notas de trabajo

- El proyecto no es un repositorio git.
- En Bash, los heredocs con scripts de Python fueron bloqueados por una comprobación de seguridad: para cambios de varias
  líneas usar las herramientas Edit/Write.
- Mantener este documento al día en cada hito (petición del autor).

## 7. Instrucción para la nueva conversación

### 7.1 Conectar el teléfono del autor (Tecno Pova Neo 2)
Los nombres de los menús pueden variar un poco según la versión de HiOS.
1. Ajustes → Mi teléfono (o «Acerca del teléfono») → tocar **7 veces** «Número de compilación».
2. Ajustes → Sistema → Opciones de desarrollador → activar **Depuración por USB** y, si aparece, **Instalar vía USB**.
3. Conectar con un cable **de datos** y, en la notificación de USB, elegir «Transferencia de archivos».
4. Desbloquear el teléfono y aceptar «¿Permitir depuración por USB?» (lo acepta el autor).
5. Comprobar: `& "C:\Users\micha\develop\android-sdk\platform-tools\adb.exe" devices -l` → debe decir `device`.
   `unauthorized`: falta el paso 4. No aparece: probar otro cable o puerto; si sigue, falta el controlador USB (descarga: pedir permiso).
6. Al terminar, desactivar la depuración por USB.

### 7.2 Prompt
> Retoma el proyecto ViralSports (sesión 8). Lee `docs/CONTINUIDAD.md`: la cabecera, 4.1.9, 4.1.10, 5 y 6.
> Hecho: backend con 140 pruebas, app con 182, y datos reales con `encender.cmd -DatosReales`: OpenLigaDB y football-data.org para
> marcadores y ESPN para noticias, siempre con fuente, autor y enlace.
>
> Objetivo: (1) comprobar un partido real en directo (Premier, Champions o Bundesliga): que pasa a «En directo», que los goles
> llegan sin recargar, cuánto tardan y que acaba en «Final»; (2) según lo que salga, decidir de dónde sale la Premier (4.1.10). No crees cuentas ni aceptes términos por mí.
>
> Aparcado por decisión mía: el primer arranque sin datos (2,0-4,6 s en el Tecno, 4.1.8). RNF-13 (iPhone) necesita un Mac.
>
> **Pídeme permiso antes de cada descarga** (nombre, origen y tamaño). Si está conectado mi teléfono, usa siempre
> `adb -s <serie>` y no lo toques sin avisar. Flutter en `C:\Users\micha\develop\flutter` (no está en el PATH), Android SDK en
> `C:\Users\micha\develop\android-sdk`, Maestro en `C:\Users\micha\develop\maestro`. Respeta la regla de derechos de autor:
> siempre la fuente visible, solo lo que permite la licencia, enlace a la nota original. Mantén este documento al día en cada hito.

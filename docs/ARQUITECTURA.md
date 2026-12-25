# ViralSports · Arquitectura

App móvil compañera (Android e iOS) de noticias deportivas: noticias propias escritas por editores de cada equipo,
noticias de medios externos con su fuente siempre visible, resultados con marcador en vivo y un foro por equipo.
Proyecto personal pensado para **un solo servidor pequeño**, no para un domingo de audiencia masiva.

Documentos relacionados: [ADR-002 · Noticias de medios externos](ADR-002-noticias-externas.md) (derechos de autor) y
[CONTINUIDAD.md](CONTINUIDAD.md) (estado del trabajo y contrato detallado de la API).

## 1. Decisiones de partida

| Decisión | Motivo |
|---|---|
| Una app Flutter para los dos sistemas, interfaz solo en español (ARB, locale `es`) | Un único código para Android e iOS; ningún texto suelto en los widgets aunque haya un solo idioma (RF-01). |
| API propia + worker, mismo repositorio y misma imagen | La app nunca habla con terceros: ni con football-data.org ni con los medios. Las claves no salen del servidor (RNF-08) y el cupo del proveedor no depende del número de usuarios (RNF-05). |
| Postgres como única pieza con estado | Datos, cupo del proveedor, avisos entre procesos (`LISTEN/NOTIFY`) y registro de consultas en un mismo sitio: nada más que operar. |
| SSE solo en la pantalla de partido | Es el único sitio donde el dato cambia mientras se mira. El resto se lee por REST con caché en el teléfono (RNF-07). |
| Foros con editor por equipo | La moderación la hace quien conoce al equipo; un editor no puede actuar en otro (RF-15, RNF-09). |
| OpenLigaDB (ODbL, sin clave: Premier, Champions, Europa League y Bundesliga) y football-data.org (plan gratuito, opcional) para fútbol; el resto de deportes, a mano | Sin adaptador no hay «en vivo»: el editor carga el marcador y queda marcado como manual (RF-11). |
| Noticias externas solo por feed o API con licencia, en tres niveles | Citar la fuente no da derecho a copiar (ADR-002). |

## 2. Vista general

```mermaid
flowchart LR
  subgraph Telefono["Teléfono (Flutter)"]
    UI["Pantallas<br/>(material_ui, go_router)"]
    VM["Estado<br/>(Riverpod 3)"]
    REPO["ApiClient + repositorios"]
    CACHE[("Caché drift<br/>respuestas y seguidos")]
    SEC[("Token de sesión<br/>flutter_secure_storage")]
    UI --> VM --> REPO
    REPO <--> CACHE
    REPO <--> SEC
  end

  subgraph Servidor["Servidor (Docker)"]
    API["API Fastify 5<br/>/v1 · JSON · SSE"]
    BUS["MatchBus<br/>LISTEN match_updated"]
    WRK["Worker<br/>marcadores · medios · retención"]
    DB[("Postgres 17")]
    MEDIA[("uploads/<br/>/media/…")]
    API --- BUS
    API <--> DB
    API <--> MEDIA
    WRK <--> DB
    DB -. "NOTIFY al confirmar" .-> BUS
  end

  REPO -- "HTTPS (REST)" --> API
  API -- "SSE solo en el partido abierto" --> REPO
  WRK -- "X-Auth-Token · ≤10/min" --> FD["football-data.org v4"]
  WRK -- "robots.txt · GET condicional · ≥5 min" --> MED["Medios: RSS/Atom<br/>o API con licencia"]
  UI -. "«Leer en {medio}»: navegador del sistema" .-> MED
```

**Flujo de un gol.** El worker consulta football-data.org (o el editor corrige con `PUT /v1/matches/:id/score`), guarda
el partido y, en la misma transacción, hace `pg_notify('match_updated', id)`. Cada proceso de la API tiene una sola
escucha `LISTEN`; si hay pantallas mirando ese partido, carga el `MatchView` y lo empuja por SSE (evento `score`). Si
nadie mira, el aviso se descarta sin tocar la base. Medido en pruebas: menos de 2 s (RNF-02).

**Lectura sin red.** La app guarda cada respuesta en drift y pinta primero la copia y luego la red
(`cacheThenNetwork`). Sin conexión muestra la copia con «Sin conexión · datos de hace X»; si el dato del servidor está
viejo (`stale`), «Dato sin confirmar desde hace X» (RF-10, RNF-06).

**Procesos.** Con PGlite (desarrollo) solo puede haber un proceso y el worker corre dentro de la API. Con Postgres
se separan: `node dist/src/main.js` (API) y `node dist/src/worker-main.js` (worker). Los dos aplican las migraciones al
arrancar; el compose hace esperar al worker a que la API esté sana para que migre uno solo.

## 3. Stack

| Capa | Elección | Por qué |
|---|---|---|
| App | Flutter 3.50 (Dart 3.14), `material_ui` 1.14 | Un código para Android e iOS. `package:flutter/material.dart` está obsoleto desde 3.47: se importa `material_ui`. |
| Estado | `flutter_riverpod` 3.5 | Un solo mecanismo (no Riverpod y Bloc a la vez). `Notifier`/`AsyncNotifier`, familias autoDispose por partido. |
| Navegación | `go_router` 18.2 | Shell con barra inferior y redirección a `/entrar?desde=` en las rutas que exigen sesión. |
| Caché local | `drift` 2.36 sin generación de código + `drift_flutter` | SQL escrito a mano; interfaz `CacheStore` con versión en memoria para pruebas (sin SQLite nativo en `flutter test`). |
| Red | `http` 1.7, SSE propio (`SseParser` incremental) | Control total del cierre: al cancelar se cierra el cliente HTTP en el acto (RNF-07). |
| Otros | `flutter_secure_storage` 11.2, `url_launcher` 6.3, `image_picker` 1.2, `intl` | Token fuera de preferencias planas; la web del medio en el navegador del sistema; fotos de portada del editor. |
| API | Node 22, TypeScript 5.9, Fastify 5 | Arranque rápido, validación con `zod` 4, `@fastify/rate-limit`, `@fastify/multipart`, `@fastify/static`. |
| Base | Postgres 17 (`pg`); PGlite para pruebas y desarrollo | Las pruebas corren contra el mismo SQL sin Docker. `LISTEN/NOTIFY` para tiempo real entre procesos. |
| Ingesta | `fast-xml-parser`, `he`, `robots-parser` | Feeds RSS/Atom a texto plano; robots.txt y Crawl-delay. |
| Correo | `nodemailer` (consola en desarrollo, SMTP en producción) | Recuperación de contraseña con código. |
| Logs | `pino` con redacción de claves y tokens | `pino-pretty` solo en desarrollo, si está instalado. |
| Pruebas | `vitest` (API), `flutter test`, Maestro, k6 | Pirámide que cabe en un portátil y dos teléfonos. |
| Despliegue | Docker (una imagen) + `docker compose` | Un servidor pequeño: base, API, worker y, en ensayo, el proveedor simulado. |

## 4. Modelo de datos

Dos migraciones en `backend/migrations/`: `001_init.sql` (núcleo) y `002_external_news.sql` (medios externos; borra las
tablas provisionales de 001 y crea las definitivas, en plural). Identificadores `uuid`; deportes con id de texto
(`futbol`, `baloncesto`…).

```mermaid
erDiagram
  sports ||--o{ competitions : agrupa
  sports ||--o{ teams : agrupa
  users ||--o{ sessions : abre
  users ||--o{ password_resets : pide
  users ||--o{ team_editors : "es editor"
  teams ||--o{ team_editors : tiene
  teams ||--o{ players : plantilla
  teams ||--o{ team_standings : clasifica
  competitions ||--o{ team_standings : en
  teams ||--o{ news : "equipo principal"
  users ||--o{ news : escribe
  news ||--o{ news_teams : relaciona
  teams ||--o{ news_teams : aparece
  teams ||--o{ matches : "team1 / team2"
  competitions ||--o{ matches : incluye
  teams ||--o{ forum_threads : foro
  forum_threads ||--o{ forum_posts : contiene
  users ||--o{ forum_posts : publica
  forum_posts ||--o{ forum_reports : reportado
  users ||--o{ audit_log : actua
  teams ||--o{ team_aliases : "alias (002)"
  news_sources ||--o{ external_articles : "publica (002)"
  external_articles ||--o{ external_article_teams : "etiquetas (002)"
  teams ||--o{ external_article_teams : "etiquetado (002)"
  news_sources ||--o{ external_article_suppressions : "lápidas (002)"
  news_sources ||--o{ news_source_polls : "consultas (002)"

  users {
    uuid id PK
    text email "NULL tras anonimizar"
    text password_hash "scrypt; NULL tras anonimizar"
    text display_name
    text role "user | admin"
    timestamptz deleted_at
  }
  sessions {
    uuid id PK
    uuid user_id FK
    text token_hash "sha256 del token opaco"
    timestamptz expires_at
  }
  teams {
    uuid id PK
    text sport_id FK
    text name
    text slug UK
    text primary_color
    text logo_path
  }
  news {
    uuid id PK
    uuid team_id FK
    uuid author_id FK
    text title "5-160"
    text summary "≤300"
    text body "texto plano"
    text source_name "con source_url, o ninguno"
    text status "draft | published"
  }
  matches {
    uuid id PK
    uuid team1_id FK
    uuid team2_id FK
    timestamptz kickoff_at
    text status "scheduled | live | finished | postponed | cancelled"
    int score1
    int score2
    jsonb detail "minuto, goles…"
    text source "provider | editor"
    bool stale
    bool override_active "el editor gana al proveedor"
    text provider_ref
  }
  forum_posts {
    uuid id PK
    uuid thread_id FK
    uuid team_id FK "denormalizado para permisos"
    uuid author_id FK
    text body "≤5000, texto plano"
    bool hidden
    timestamptz edited_at
    timestamptz deleted_at
  }
  news_sources {
    uuid id PK
    text slug UK
    text kind "feed | guardian"
    text content_policy "link_only | snippet | full_text"
    int max_excerpt_chars "0-300"
    text image_policy "none | licensed"
    text license_url
    text terms_url
    timestamptz terms_reviewed_at
    text api_key_env "NOMBRE de la variable, no la clave"
    int min_poll_interval_s "≥300"
    int retention_days
    bool enabled
  }
  external_articles {
    uuid id PK
    uuid source_id FK
    text original_url
    text title
    text excerpt "texto plano, ≤300"
    text body "solo con licencia"
    text image_url "solo con licencia de imágenes"
    timestamptz published_at
  }
  news_source_polls {
    uuid id PK
    uuid source_id FK
    text outcome "ok | not_modified | error | skipped"
    int requests_made
    int items_new
  }
```

Tablas sin relaciones dibujadas: `team_provider_refs` (migración 003: número del equipo en cada proveedor → equipo),
`provider_calls` (una fila por llamada a football-data.org u OpenLigaDB: contador y limitador de
ventana deslizante de RNF-05), `worker_jobs` (última ejecución y último éxito de cada tarea del worker; `/v1/health` lo
expone), `client_errors` (errores de la app, RNF-14), `audit_log` (acciones de editores y administración).

Restricciones que imponen reglas del producto en la propia base: `CHECK ((source_name IS NULL) = (source_url IS NULL))`
en `news`; `CHECK (team1_id <> team2_id)` y `UNIQUE (provider, provider_ref)` en `matches`; en `news_sources`,
`enabled_requires_terms_review`, `full_text_requires_license`, `licensed_images_require_license`,
`feed_requires_endpoint`, `max_excerpt_chars BETWEEN 0 AND 300` y `min_poll_interval_s >= 300`.

## 5. API

Prefijo `/v1`, JSON. Identidad: token opaco en `Authorization: Bearer …` (en base solo su sha256). Sin token se es
visitante y se puede leer todo lo público (RF-19). Errores: `{ "error": { "code", "message", "details"? } }`, con
`Retry-After` en 429. Tope global de 600 peticiones por minuto e IP (`RATE_LIMIT_PER_MINUTE`). Las fotos se sirven en
`/media/…` desde el mismo origen. El contrato campo a campo está en [CONTINUIDAD.md §3](CONTINUIDAD.md).

| Área | Rutas | Quién |
|---|---|---|
| Cuenta | `POST /auth/register`, `/auth/login`, `/auth/logout`, `/auth/password/forgot`, `/auth/password/reset`; `GET/PATCH/DELETE /me` | Público / sesión |
| Catálogo | `GET /sports`, `/competitions`, `/teams?sport=&q=`, `/teams/:idOrSlug` (ficha en una petición), `/teams/:id/roster` | Público |
| Inicio | `GET /home?follow=id1,id2` (los seguidos viven en el teléfono) | Público |
| Noticias propias | `GET /news`, `/news/:id`, `/teams/:id/news`; `POST /news`, `PATCH/DELETE /news/:id`, `POST /uploads` | Público / editor del equipo |
| Noticias externas | `GET /external-news`, `/external-news/:id`, `/sources`; `DELETE /teams/:teamId/external-news/:articleId` | Público / editor del equipo |
| Partidos | `GET /matches?from&to`, `/teams/:id/matches`, `/matches/:id`, **SSE** `/matches/:id/stream`; `POST /matches`, `PUT /matches/:id/score`, `DELETE /matches/:id/override` | Público / editor del equipo |
| Plantilla y clasificación | `POST /teams/:id/roster`, `PATCH/DELETE /roster/:id`, `PUT /teams/:id/standings/:competitionId` | Editor del equipo |
| Foro | `GET /teams/:id/forum/threads`, `/forum/threads/:id`, `/forum/threads/:id/posts`; `POST` hilo y mensaje; `PATCH/DELETE /forum/posts/:id`; `POST /forum/posts/:id/report` | Público / sesión |
| Moderación | `POST /forum/posts/:id/hide|restore`, `POST /forum/threads/:id/pin|hide|restore`, `GET /moderation/reports`, `POST /moderation/reports/:id/resolve` | Editor del equipo / admin |
| Administración | `/admin/sports`, `/admin/competitions`, `/admin/teams` (+ `aliases`, `editors`), `/admin/users`, `/admin/sources` (+ `takedown`, `poll`, `polls`), `/admin/external-news/:id/suppress`, `/admin/provider-usage`, `/admin/client-errors` | Admin |
| Varios | `GET /health`; `POST /telemetry/errors` | Público |

## 6. Requisitos: implementación y prueba

Prueba API = `backend/test/…` (vitest, PGlite); app = `app/test/…` (`flutter test`); Maestro = `app/.maestro/…`.

### Funcionales

| Id | Requisito | Implementación | Prueba |
|---|---|---|---|
| RF-01 | Interfaz en español: navegación, errores, fechas, estados | `app/lib/l10n/app_es.arb`; `errorText()` por código; `match_format.dart`; `intl` `es` | app `match_format_test` (estados), `api_client_test` (texto de todos los códigos), `formatters_test`; Maestro 01 |
| RF-02 | Listar deportes y equipos; buscar por nombre | `GET /sports`, `GET /teams?q=` (sin tildes, `search_name`); `teams_screen.dart` | API `roles` («busca equipos sin depender de tildes») |
| RF-03 | Ficha de equipo en una petición | `GET /teams/:idOrSlug`; `team_screen.dart` | app `navigation_test`, `data_age_banners_test`; Maestro 01 |
| RF-04 | Leer una noticia completa | `GET /news/:id` (borradores solo para su editor); `news_screen.dart` | app `navigation_test` (con fuente citada); Maestro 01 |
| RF-05 | Solo el editor del equipo crea y edita noticias | `permissions.ts`; `POST/PATCH /news`; `news_editor_screen.dart` | API `roles`; app `news_editor_test`; Maestro 05 |
| RF-06 | Seguir equipos; el inicio prioriza los seguidos | Seguidos en drift; `GET /home?follow=`; `follow_button.dart` | app `navigation_test` («seguir equipo → `?follow=`») |
| RF-07 | Tablero del día | `GET /matches?from&to` (día local en UTC); `results_screen.dart` | API `matches-live`; app `navigation_test` (rango UTC); Maestro 02 |
| RF-08 | Pantalla de partido con estado, antigüedad y minuto | `MatchView`; `match_screen.dart` | app `match_screen_test`, `match_format_test` |
| RF-09 | Marcador por SSE sin recargar | `MatchBus` + `/matches/:id/stream`; `MatchController` | API `matches-live` (< 2 s); app `match_screen_test`, `match_controller_test`; Maestro 02 |
| RF-10 | Dato viejo: último valor y aviso | `stale` calculado (`domain/match.ts`); `StaleBanner`/`OfflineBanner` | API `matches-live`, unit `domain`; app `data_age_banners_test` |
| RF-11 | El editor corrige el marcador; queda como manual | `PUT /matches/:id/score` (`override_active`, `source: editor`) | API `matches-live` (otro editor → 403); app `match_screen_test`; Maestro 05 |
| RF-12 | Foro por equipo, lectura libre | `GET /teams/:id/forum/threads`, posts | app `forum_test`; Maestro 03 |
| RF-13 | Publicar exige cuenta | `requireActor`; la app oculta «Nuevo hilo» sin sesión | API `roles`; app `forum_test`; Maestro 03 |
| RF-14 | El autor edita o borra durante 15 min | `domain/forum-rules.ts` (`EDIT_WINDOW_EXPIRED`); `ForumPost.canAuthorChange` | unit `domain`; API `forum-and-accounts`; app `forum_models_test` |
| RF-15 | El editor oculta, restaura y fija; no en otro equipo | `/forum/.../hide|restore|pin` | API `roles`; app `forum_test`; Maestro 05 |
| RF-16 | Reportes; cola del editor y global del admin | `POST /forum/posts/:id/report`, `/moderation/reports`; `moderation_screen.dart` | API `roles` |
| RF-17 | Registro, acceso, salida y recuperación | `src/auth/routes.ts`; `auth_screens.dart`; con la sesión caducada, `ApiClient` la cierra y repite la petición sin token | API `forum-and-accounts` («cuentas»); app `session_test`, `login_flow_test`, `session_expired_test`, `api_client_test`; Maestro 04 |
| RF-18 | Borrar la cuenta anonimiza y revoca el rol de editor | `DELETE /me`: anonimiza **en el acto** (dentro del plazo de 30 días) y borra `team_editors` | API `forum-and-accounts` («cuentas») |
| RF-19 | Se usa sin cuenta para leer | Sin token = visitante; `sessionRedirect` solo en rutas que lo exigen | API `roles`; app `session_test`; Maestro 01–03 |
| RF-20 | Alta de fuente con nivel, términos y fecha de revisión | `/admin/sources`; `activationProblems()` | API `external-news` («alta y activación de fuentes») |
| RF-21 | Externas en inicio y ficha con «Medio externo», medio, autor y enlace | `latestExternal`/`external`; `ExternalNewsCard` | API `external-news`; app `external_news_widgets_test`, `navigation_test` |
| RF-22 | Tocar abre lectura si hay extracto o licencia; si no, la web | `ExternalNewsCard` → `ExternalArticleScreen` u `openOriginal` | app `external_news_widgets_test` |
| RF-23 | Retirar fuente o pieza sin que vuelva | `takedown`, `suppress` + `external_article_suppressions` | API `external-news` («retiradas…») |
| RF-24 | «Fuentes y créditos» | `GET /sources`; `SourcesScreen` (`/fuentes`) | API `external-news`; app `navigation_test` |

### No funcionales

| Id | Objetivo | Implementación | Cómo se acepta / estado |
|---|---|---|---|
| RNF-01 | Ficha y listado p95 < 800 ms a 20 rps durante 10 min | Ficha en una petición; índices; `Cache-Control` en lecturas públicas | `backend/load/k6-rnf01.js` contra el compose de ensayo. **Cumple** (sesión 5, k6 2.4.0, 10 min a 20 rps, en local y con la semilla): p95 7,46 ms ficha y 6,52 ms listados, 0 fallos de 12 003. |
| RNF-02 | Cambio guardado en pantalla en < 2 s | `NOTIFY` en la transacción + SSE | API `matches-live` (< 2 s); medición en teléfono pendiente |
| RNF-03 | Arranque en frío < 3 s en Android de gama media | Sesión y seguidos restaurados sin bloquear; roles al día en segundo plano (`app.dart`) | **Cumple en uso normal** en un Tecno LG6n (Android 12, Helio G85, 4 GB; build profile, sesión 6): 10 arranques, mediana 1,04 s, máximo 1,51 s. **No siempre la primera vez que se abre** (sin datos): 1,99–4,59 s en 8 intentos, 5 por encima de 3 s (CONTINUIDAD 4.1.8) |
| RNF-04 | Si el proveedor cae, se sirve el último snapshot con aviso | Worker conserva el último dato y marca `stale` | API `worker`; ensayo `curl -X POST localhost:4010/__fail?on=1` |
| RNF-05 | ≤ 10 peticiones/min al proveedor, haya los usuarios que haya | `DbQuota` (`provider_calls`, ventana deslizante); la app nunca llama al proveedor | API `worker` («tope duro», «las lecturas no generan llamadas») |
| RNF-06 | Sin red, última ficha y marcador; publicar avisa sin indicador eterno | `cacheThenNetwork`, drift; errores `NETWORK`/`TIMEOUT` | app `match_controller_test`, `data_age_banners_test`; modo avión en aparato pendiente |
| RNF-07 | Solo el partido en primer plano mantiene SSE | `AppLifecycleListener`, `TickerMode`; cierre del cliente al cancelar; `MAX_STREAMS` y `TOO_MANY_STREAMS` | app `sse_test`, `match_controller_test`, `match_screen_test`; API `matches-live` |
| RNF-08 | La clave del proveedor no está en el binario, el repositorio ni los logs | Solo en el entorno del servidor; `LOG_REDACT`, `redactUrl()`; `scripts/scan-artifact.mjs` | API `worker`, `external-news`; unit `external-news-text`; `scan-artifact.mjs` sobre el APK debug: limpio (sesión 4) |
| RNF-09 | Publicar sin sesión falla; un editor no modera otro equipo | `permissions.ts`, `FORBIDDEN_TEAM` | API `roles`, `external-news`; Maestro 05 (`rechazo_otro_editor.js`) |
| RNF-10 | Foro: 1 mensaje cada 10 s y 30 por hora | `forum-rules.ts` con bloqueo de fila del usuario | unit `domain`; API `forum-and-accounts` |
| RNF-11 | El cuerpo no ejecuta HTML: se guarda texto | Texto plano en base; `htmlToText()` en la ingesta; `Text` en Flutter | API `forum-and-accounts` (etiqueta script); unit `external-news-text` |
| RNF-12 | Estados sin depender del color; área táctil y etiquetas para lector | Icono + texto en estados; `semanticLabel`; tema con contraste | app `match_format_test`, `external_news_widgets_test`, `talkback_test` (activar partido y «Seguir» con la acción del lector), revisión con TalkBack 16.0 en emulador (sesión 5), `maestro_selectors_test` (cada bloque de la noticia es su propio nodo; el título, encabezado); Maestro lee esas etiquetas en Android; revisión con TalkBack/VoiceOver pendiente |
| RNF-13 | iOS actual y anterior; Android 8 o superior; teléfono primero | `minSdk` 24 (Flutter 3.50), iOS 15.0 | Android: los cinco recorridos pasan en un emulador Android 16 y en un teléfono Android 12 (sesión 6; APK debug, minSdk 24). Falta un teléfono Android 8 real e **iOS** (necesita Mac) |
| RNF-14 | Errores de la app registrados desde la primera beta | `ErrorReporter` → `POST /telemetry/errors` → `client_errors`; `GET /admin/client-errors` | Fallo provocado en aparato: pendiente |
| RNF-15 | Extracto ≤ 300 caracteres; sin licencia, sin cuerpo ni imagen | `applyPolicy()`, `SNIPPET_HARD_CAP`, `CHECK`s | unit `external-news-policy`; API `external-news` |
| RNF-16 | Una consulta por fuente e intervalo (≥ 5 min), con robots.txt | `next_poll_at`, `PoliteFetcher` | API `external-news` (20 peticiones → 1 consulta); unit `external-news-polite-fetcher` |
| RNF-17 | Términos revisados al menos una vez al año | `termsReviewDue` (365 días) en `/admin/sources` | unit `external-news-policy` |

### Los cinco recorridos (Maestro, `app/.maestro/`)

1. `01_inicio_equipo_noticia` — inicio en español → equipo → noticia.
2. `02_resultados_partido_en_vivo` — tablero → partido → gol emitido por el ensayo (`scripts/marcador_ensayo.js`).
3. `03_foro_sin_cuenta` — leer el foro sin cuenta; publicar pide entrar.
4. `04_entrar_y_responder` — entrar, responder y ver la respuesta.
5. `05_editor_publica_modera_corrige` — la editora publica, oculta un mensaje y corrige el marcador; el editor de otro
   equipo recibe rechazo (`scripts/rechazo_otro_editor.js`, 403 `FORBIDDEN_TEAM`).

**Pasan los cinco seguidos en un emulador Android 16** contra el backend local con semilla limpia (3 min 29 s, Maestro
2.14.0). Al pasarlos salieron dos defectos de la app, ya arreglados y cubiertos por pruebas de widgets: la noticia era un
solo nodo de accesibilidad, y entrar desde la pestaña Cuenta dejaba encima un formulario vacío (el router se refrescaba
también al abrir sesión). Falta pasarlos en un iPhone.

## 7. Medios externos y derechos de autor

Resumen de [ADR-002](ADR-002-noticias-externas.md):

- Tres niveles por fuente según su licencia: `link_only` (titular, autor, fecha, enlace), `snippet` (+ extracto del propio
  feed, ≤ 300 caracteres) y `full_text` (solo con `licenseName` + `licenseUrl`). Sin licencia de imágenes no hay foto.
- Siempre visibles el medio, el autor y el enlace a la nota original; «Leer en {medio}» abre el navegador del sistema,
  nunca un WebView.
- Una fuente no se activa sin términos revisados (`termsUrl` + `termsReviewedAt`): lo impiden la API (422
  `NOT_ACTIVATABLE`) y un `CHECK` en la base. Revisión anual (`termsReviewDue`).
- Solo feeds RSS/Atom o API con licencia; nunca se raspa HTML. `PoliteFetcher`: robots.txt, Crawl-delay, User-Agent
  honesto, GET condicional, una consulta por intervalo (≥ 5 min) sea cual sea el número de usuarios.
- Retirada inmediata a petición del medio (`takedown`, `suppress`) con lápida para que no vuelva; las piezas caducan
  (`retention_days`). Modo comercial (`APP_COMMERCIAL_MODE`) que deja fuera las fuentes que no lo permiten.
- «Transcribir» solo de dos formas: licencia `full_text` o **nota propia** del editor que cita y enlaza
  (`news.source_name` + `source_url`).
- ViralSportsNews.net está bloqueado por defecto (`NEWS_BLOCKED_HOSTS`). La semilla usa una fuente **ficticia**
  («Diario Ejemplo (ficticio)», dominio reservado `.test`).

## 8. Despliegue

Una imagen (`backend/Dockerfile`, multietapa sobre `node:22-bookworm-slim`, usuario sin privilegios) sirve para la API,
el worker, la semilla y el proveedor simulado. `docker-compose.yml` en la raíz:

```mermaid
flowchart LR
  subgraph compose["docker compose (proyecto viralsports)"]
    db[("db · postgres:17<br/>volumen pgdata<br/>sin puerto publicado")]
    api["api · :3000<br/>volumen uploads<br/>healthcheck /v1/health"]
    worker["worker"]
    mock["mock-provider · 127.0.0.1:4010<br/>(perfil «ensayo»)"]
  end
  app["App / k6 / Maestro"] --> api
  api --> db
  worker --> db
  worker -. "ensayo" .-> mock
  worker -. "producción" .-> fd["football-data.org y medios"]
  api -. "espera db sana" .- db
  worker -. "espera api sana (migra uno solo)" .- api
```

- **Configuración.** Las claves (`FOOTBALL_DATA_TOKEN`, `GUARDIAN_API_KEY`, `SMTP_URL`…) solo viven en el archivo de
  entorno (`backend/.env`, o el que indique `VIRALSPORTS_ENV_FILE`); nunca en el compose ni en la imagen. El compose solo
  fija lo que depende de la topología (`DATABASE_URL`, `UPLOAD_DIR`, `HOST`, `PORT`).
- **Producción** (`NODE_ENV=production`): la API no arranca sin Postgres, `MAIL_TRANSPORT=smtp` + `SMTP_URL`, un
  `NEWS_USER_AGENT` con URL real y `WORKER_TICK_SECONDS ≥ 60`. Delante, un proxy con TLS (y `TRUST_PROXY=true` para que el
  límite por IP vea la IP real). La semilla se niega a correr en producción.
- **Ensayo** (`backend/ensayo.env`, todo ficticio): proveedor simulado en lugar de football-data.org, feed ficticio,
  cuentas de demostración, tick de 15 s y tope de peticiones elevado para k6.
- **App.** El origen de la API llega por `--dart-define=API_ORIGIN=…` (no es un secreto: la app no lleva claves).
  Android permite tráfico sin TLS solo en debug y solo hacia `10.0.2.2`/`localhost`.
- **Copias.** Basta con respaldar el volumen `pgdata` (o `pg_dump`) y `uploads`.

## 9. Riesgos

| Riesgo | Impacto | Mitigación |
|---|---|---|
| Uso de contenido ajeno más allá de la licencia | Legal | ADR-002: niveles por licencia aplicados en código y base, revisión anual de términos, retirada inmediata, fuentes reales importadas desactivadas. Revisión por un abogado antes de publicar en tiendas o con ingresos. |
| football-data.org cambia su API, su cupo o su plan gratuito | Sin marcadores automáticos | Prueba de contrato con un JSON guardado (`provider-contract.test.ts`); límite duro de 10/min; si falla se sirve el último dato con aviso y el editor puede cargar a mano. |
| Picos de conexiones SSE | Memoria y descriptores del servidor | SSE solo en el partido en primer plano, cierre al salir o pasar a segundo plano, tope `MAX_STREAMS` (2000) con `TOO_MANY_STREAMS` y degradación a REST. |
| Un solo servidor | Caída total | Los datos están en un volumen respaldable; la app sigue leyendo su caché sin red. Escala vertical primero; la API no guarda estado salvo las conexiones SSE. |
| Abuso en el foro (spam, acoso) | Moderación | Cupos (10 s / 30 por hora), reportes con cola por equipo y global, ocultación por el editor, `audit_log`. |
| Fuga de claves | Cupo agotado o suplantación | Claves solo en el entorno del servidor; redacción en logs y en la base; la app no lleva claves (`scan-artifact.mjs` para el APK). |
| Etiquetado erróneo de noticias externas | Noticia en el equipo equivocado | Emparejado prudente por nombre y alias; el editor del equipo quita la etiqueta; la administración ajusta alias. |
| Huecos de verificación en aparato | Defectos no vistos por las pruebas automáticas | Recorridos Maestro ya pasados en emulador Android. TalkBack revisado en emulador (sesión 5). Recorridos y arranque en frío hechos en un teléfono Android 12 (sesión 6). TalkBack con gestos probado por el autor. Pendiente: iOS y VoiceOver, primer arranque sin datos (ver CONTINUIDAD.md). |

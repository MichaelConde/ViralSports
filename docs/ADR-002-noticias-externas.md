# ADR-002 · Noticias de medios externos con atribución y licencia

Estado: **aceptada** · diciembre 2026 (propuesta en `docs/historico/noticias-externas/`, fusionada en `backend/` y `app/` en las sesiones 2 a 4)
Modifica: documento de arquitectura, sección 1 («Noticias: se escriben en este producto»).
Ver también: [ARQUITECTURA.md](ARQUITECTURA.md) (visión general, modelo de datos y matriz de requisitos).

## Contexto

Se quiere que la app muestre noticias de otros medios deportivos además de las propias, consultándolas desde la API
propia y siempre con la fuente original visible. La app nunca llama a los medios: el worker los consulta, guarda solo
lo que permite la licencia y la app lee nuestra API.

Hay una distinción que decide todo el diseño: **citar la fuente no da permiso para copiar el texto**. Los hechos
(«el equipo X ganó 2-1») no tienen dueño; la redacción, las fotos y los titulares elaborados sí. Poner «Fuente: Medio X»
debajo de un artículo copiado entero sigue siendo copiar sin permiso.

> Esto no es asesoramiento legal. Es una forma prudente de diseñar el producto. Si la app se publica en tiendas, tiene
> ingresos o se dirige a un país concreto, conviene que un abogado de propiedad intelectual de ese país revise las fuentes.

### Qué dicen las normas, a grandes rasgos

| Marco | Idea práctica |
|---|---|
| Convenio de Berna, art. 2.8 | Las noticias del día y los simples hechos no están protegidos. La forma en que un medio los cuenta, sí. |
| UE, Directiva 2019/790, art. 15 (en España, transpuesta en 2021) | Los editores de prensa tienen un derecho sobre el uso en línea de sus publicaciones. Quedan fuera los enlaces y las «palabras sueltas o extractos muy breves». |
| EE. UU., *fair use* | Se decide caso por caso. Un servicio que republicaba extractos de forma sistemática perdió el juicio (*AP v. Meltwater*, 2013). |
| Traducción | Traducir un artículo es una obra derivada: necesita permiso igual que copiarlo. |
| Términos de cada medio | Un feed RSS sirve para leerlo en un lector, no es una licencia para republicar. Muchos medios lo limitan al uso personal o no comercial. |
| Fotografías | Suelen pertenecer a agencias. Que aparezcan en un feed no da permiso para mostrarlas. |

## Decisión

La app muestra noticias externas en tres niveles. Cada fuente tiene uno, y el nivel lo fija su licencia, no la voluntad
de mostrar más.

| Nivel (`contentPolicy` en administración, `contentMode` en la respuesta pública) | Qué se guarda y se muestra | Cuándo se puede usar |
|---|---|---|
| `link_only` | Titular, autor, fecha y enlace. | Siempre que los términos permitan enlazar. Es el nivel por defecto. |
| `snippet` | Lo anterior más el extracto que **el propio medio** publica en su feed, recortado a `maxExcerptChars` (300 como máximo). | Cuando los términos del feed o de la API lo permiten. |
| `full_text` | Texto completo. | Solo con una licencia explícita (`licenseName` + `licenseUrl`): API con licencia (por ejemplo The Guardian Open Platform, si sus condiciones vigentes lo cubren), contenido Creative Commons o acuerdo firmado con el medio o una agencia. |

En todos los niveles se muestran siempre el medio, el autor y el enlace a la nota original. El botón principal
(«Leer en {medio}») lleva a la web del medio, que se abre en la pestaña del navegador del sistema (Custom Tabs o
SFSafariViewController, y si no se puede, la aplicación externa) para que el lector vea el sitio del medio con su URL y su
publicidad. Nunca se usa WebView.

Para «transcribir» una noticia hay dos caminos legítimos:

1. **Licencia**: una fuente `full_text` con `licenseName` y `licenseUrl`.
2. **Nota propia**: un editor escribe su propia pieza con los hechos, cruzando varias fuentes, y enlaza las originales
   (campos `sourceName` y `sourceUrl` de la noticia propia, que la app muestra como «Fuente: …» con enlace). Así trabaja
   una redacción. No vale parafrasear frase a frase un único artículo, ni con IA.

### Fuera de alcance

- Raspar o descargar el HTML de las páginas de artículos. El sistema solo usa lo que el medio sindica (feed o API).
- Traducir, resumir o reescribir contenido ajeno, salvo licencia que lo permita (`modificationsAllowed`). La app muestra
  el idioma original y lo indica.
- Mostrar fotos de terceros sin licencia que cubra imágenes (`imagePolicy: 'licensed'`). Sin ella, la tarjeta no lleva foto.
- WebView que enmarque la web del medio dentro de la app.
- ViralSportsNews.net: bloqueado por defecto (`NEWS_BLOCKED_HOSTS`), como fija la sección 9 del documento de arquitectura.

## Cómo lo aplica el código

Las reglas no dependen de que alguien se acuerde de ellas: están en el código, en la base y en las pruebas. Código en
`backend/src/modules/external-news/`; esquema en `backend/migrations/002_external_news.sql`; pruebas en `backend/test/`.

| Regla | Dónde se aplica | Prueba |
|---|---|---|
| Sin términos revisados no se activa una fuente | `activationProblems()` (`domain/policy.ts`) en la API → 422 `NOT_ACTIVATABLE`; `CONSTRAINT enabled_requires_terms_review` en la base | `unit/external-news-policy`, `api/external-news` («no deja activar…», «la base rechaza activar…») |
| Texto completo e imágenes solo con licencia | `activationProblems()` y `CONSTRAINT full_text_requires_license` / `licensed_images_require_license` | `unit/external-news-policy`, `api/external-news` («no deja pedir texto completo sin licencia») |
| Lo que la licencia no cubre no se guarda | `applyPolicy()` antes de insertar (`ingest/ingest-service.ts`) | `unit/external-news-policy`, `api/external-news` («guarda extracto corto en texto plano, sin cuerpo ni imagen…») |
| Si la licencia se endurece, lo guardado se recorta al momento | `fieldsToPurge()` + `purgeFields()` en el `PATCH`; `gateForDisplay()` al servir | `api/external-news` («bajar la política recorta lo ya guardado…») |
| La API ni siquiera pide el cuerpo sin licencia | `GuardianAdapter.buildUrl()` | `unit/external-news-adapters` |
| Extracto de 300 caracteres como máximo | `SNIPPET_HARD_CAP` y `CHECK (max_excerpt_chars BETWEEN 0 AND 300)` | `unit/external-news-policy` |
| Atribución y enlace siempre presentes | `toPublicArticle()` (`http/serializer.ts`): `originalUrl` y `attribution` obligatorios; plantilla con `{source}` obligatoria (`CHECK attribution_template LIKE '%{source}%'`) | `api/external-news` («lista con fuente, enlace y atribución obligatorios»); en la app `external_news_widgets_test.dart` y `navigation_test.dart` |
| robots.txt, Crawl-delay e identificación honesta (`NEWS_USER_AGENT`, obligatorio con URL real en producción) | `PoliteFetcher` (`fetch/polite-fetcher.ts`) y `config.ts` | `unit/external-news-polite-fetcher`, `unit/config` |
| Una consulta por fuente e intervalo (mínimo 5 min), sea cual sea el número de usuarios | `next_poll_at` y `CHECK (min_poll_interval_s >= 300)`; consulta manual antes de tiempo → 429 con `Retry-After` | `api/external-news` («una consulta por intervalo aunque se pida 20 veces…», «consultar a mano antes del intervalo…») |
| GET condicional (ETag, Last-Modified) | `PoliteFetcher.get()` | `unit/external-news-polite-fetcher`, `api/external-news` |
| Claves solo en el servidor, nunca en la base, los logs ni las respuestas | `apiKeyEnv` guarda el **nombre** de la variable; `redactUrl()` y `redactSecretsInText()` (`domain/text.ts`); `LOG_REDACT` | `api/external-news` («la vista de administración dice si hay clave sin enseñarla»), `unit/external-news-text` |
| Retirada a petición del medio, sin que la pieza vuelva | `takedown` (fuente) y `suppress` (pieza) con lápida en `external_article_suppressions` | `api/external-news` («retirada total…», «retirada de una pieza…») |
| Las piezas externas caducan | `retention_days` y `purgeExpired()`, una vez al día desde el worker (`worker_jobs.name = 'external-retention'`) | `api/external-news` («la retención borra lo que caduca») |
| Modo comercial: fuera las fuentes que no lo permiten | `APP_COMMERCIAL_MODE` en la ingesta y en `/v1/sources` | `unit/external-news-policy`, `api/external-news` («en modo comercial salta…») |
| Texto plano, nunca HTML (RNF-11) | `htmlToText()` al guardar; `Text` en Flutter | `unit/external-news-text`, `api/external-news` |
| Etiquetado de equipos prudente y corregible | `TeamMatcher` (nombre, nombre corto y `team_aliases`, con `nameVariants`); el editor del equipo quita una etiqueta mal puesta | `unit/external-news-teams`, `api/external-news` («alias de equipo…», «el editor del equipo quita una etiqueta…») |

## Requisitos nuevos

- **RF-20.** El administrador da de alta una fuente con su nivel, la URL de sus términos y la fecha en que los revisó.
- **RF-21.** Las noticias externas aparecen en el inicio y en la ficha del equipo con la etiqueta «Medio externo», el medio, el autor y el enlace.
- **RF-22.** Tocar una noticia externa abre la pantalla de lectura si hay extracto o licencia, y la web del medio si solo hay titular.
- **RF-23.** El administrador retira una fuente entera o una pieza; lo retirado desaparece de la app y no vuelve a entrar.
- **RF-24.** La app tiene una página «Fuentes y créditos» con los medios usados y sus licencias (`GET /v1/sources`).
- **RNF-15.** Ningún extracto supera 300 caracteres, y sin licencia no se guarda cuerpo ni imagen.
- **RNF-16.** Cada fuente se consulta como mucho una vez por intervalo (mínimo 5 minutos), respetando robots.txt.
- **RNF-17.** Los términos de cada fuente se revisan al menos una vez al año (`termsReviewDue` en el panel, a los 365 días).

## API

Prefijo `/v1`, JSON. Identidad con el mismo mecanismo que el resto de la API: **sesiones opacas** del backend principal
(`Authorization: Bearer <token>`, guardado como hash en `sessions`); no hay JWT ni `JWT_SECRET`. Los errores siguen el
formato común `{ "error": { "code", "message", "details"? } }`; 429 lleva cabecera `Retry-After`.

Lectura pública, sin cuenta:

| Método | Ruta | Respuesta |
|---|---|---|
| GET | `/v1/external-news?team=<slug>&limit=&cursor=` | `{ items: ExternalArticle[], nextCursor }`, por fecha, filtro opcional por equipo |
| GET | `/v1/external-news/:id` | `ExternalArticle` (404 `NOT_FOUND` si no existe o el id no es válido) |
| GET | `/v1/sources` | `{ items: [{ slug, name, homepageUrl, contentMode, licenseName, licenseUrl }] }`, solo fuentes activas |

Las mismas piezas llegan también dentro de `GET /v1/home` (`followedExternal`, `latestExternal`) y de la ficha
`GET /v1/teams/:idOrSlug` (`external`), con el mismo contrato.

Editor del equipo (sesión con rol de editor de ese equipo):

| Método | Ruta | Uso |
|---|---|---|
| DELETE | `/v1/teams/:teamId/external-news/:articleId` | Quita la etiqueta de su equipo de una pieza mal emparejada. 204; otro equipo → 403 `FORBIDDEN_TEAM` |

Administración (rol `admin`; sin sesión 401 `UNAUTHENTICATED`, otro rol 403 `FORBIDDEN`):

| Método | Ruta | Uso |
|---|---|---|
| GET | `/v1/admin/sources` | `{ items }` con `activationProblems`, `termsReviewDue` y `apiKeyConfigured` (sin la clave) |
| POST | `/v1/admin/sources` | Alta (201). Si pide `enabled: true` y no se puede: 422 `NOT_ACTIVATABLE` con `details.problems: string[]` |
| PATCH | `/v1/admin/sources/:id` | Cambio parcial; recorta lo guardado si la licencia se endurece (queda en `audit_log`) |
| POST | `/v1/admin/sources/:id/takedown` | `{ "reason" }` → desactiva y borra todo lo de la fuente: `{ source, deletedArticles }` |
| POST | `/v1/admin/sources/:id/poll` | Consulta manual; 429 `RATE_LIMITED` con `Retry-After` y `details.retryAt` si es pronto |
| GET | `/v1/admin/sources/:id/polls` | `{ items }`: últimas 50 consultas (`outcome`, estado HTTP, peticiones, piezas vistas, nuevas y actualizadas, mensaje) |
| POST | `/v1/admin/external-news/:id/suppress` | `{ "reason" }` → retira una pieza (204) y deja lápida para que no vuelva |
| PUT | `/v1/admin/teams/:id/aliases` | `{ "aliases": string[] }` → sustituye la lista de alias del equipo para el etiquetado |

Ejemplo de respuesta pública (pieza de la fuente **ficticia** de la semilla; el dominio `.test` no existe):

```json
{
  "id": "7d1c1d6e-…",
  "kind": "external",
  "contentMode": "snippet",
  "title": "El Atlético Ribera llega al derbi como líder",
  "excerpt": "El equipo suma cinco victorias seguidas y recibe al Montaña CF con la grada llena.",
  "body": null,
  "author": "Ana Ruiz",
  "imageUrl": null,
  "language": "es",
  "publishedAt": "2026-12-17T16:30:00.000Z",
  "originalUrl": "https://diario-ejemplo.test/deportes/demo-1",
  "source": { "slug": "diario-ejemplo", "name": "Diario Ejemplo (ficticio)", "homepageUrl": "https://diario-ejemplo.test/" },
  "attribution": { "text": "Fuente: Diario Ejemplo (ficticio) · Ana Ruiz", "licenseName": null, "licenseUrl": null, "modificationsAllowed": false },
  "teams": [{ "id": "…", "slug": "atletico-ribera", "name": "Atlético Ribera" }]
}
```

## Modelo de datos (migración 002)

Tablas en plural: `team_aliases`, `news_sources` (nivel, licencia, términos, plantilla de atribución, retención,
intervalo, estado de consulta, `api_key_env`), `external_articles` (solo los campos que permite la política),
`external_article_teams`, `external_article_suppressions` (lápidas) y `news_source_polls` (una fila por consulta:
evidencia de cupo y de errores). Diagrama completo en [ARQUITECTURA.md](ARQUITECTURA.md#modelo-de-datos).

## En la app

`app/lib/features/external_news/`: `ExternalNewsCard` (etiqueta «Medio externo», medio, autor, extracto si lo hay,
atribución con semántica para lector de pantalla y botón «Leer en {medio}»), `ExternalArticleScreen` (aviso de extracto,
de solo titular, de idioma original sin traducir y de licencia), `SourceAttribution`, `openOriginal`
(`LaunchMode.inAppBrowserView` y, si falla, `externalApplication`; nunca WebView) y `SourcesScreen` («Fuentes y créditos»,
ruta `/fuentes`). Cadenas en `app/lib/l10n/app_es.arb`.

## Medios que no dejan modificar su feed (sesión 6)

ESPN.com permite mostrar sus feeds si no se cambian titular, resumen ni enlace, y eso incluye recortar. Con
`adapterConfig: { "verbatim": true }` el extracto se guarda entero o no se guarda, y la app no lo corta. Con
`adapterConfig.sport` (o `sportByPath`, según la ruta del enlace) solo se etiquetan equipos de ese deporte.

Los marcadores también citan su origen: cada partido lleva `dataSource` (texto, enlace y licencia; `src/provider/attribution.ts`)
y `GET /v1/sources` lista los proveedores activos en `dataSources`.

## Cómo añadir un medio

1. Busca si el medio ofrece **API con licencia** o **feed RSS/Atom**. Si solo hay web, no se añade: no se raspa.
2. Lee sus términos. Anota en `termsNotes` qué permiten: enlazar, extracto, texto completo, imágenes, uso comercial,
   atribución exigida y límites de peticiones.
3. Elige el nivel más bajo que cubra lo que quieres mostrar. Ante la duda, `link_only` o `snippet`.
4. Si es una API, guarda la clave en el entorno del servidor y pon solo el **nombre** de la variable en `apiKeyEnv`.
5. Da de alta la fuente desactivada (`POST /v1/admin/sources` o `npm run sources:import -- sources.example.json`), revisa
   `activationProblems` y actívala con `termsUrl` y `termsReviewedAt`.
6. Si el equipo aparece con otro nombre en ese medio, añade alias con `PUT /v1/admin/teams/:id/aliases`.
7. Si el medio necesita un formato nuevo, escribe un adaptador (`SourceAdapter` en `adapters/`), añade su `kind` a una
   migración nueva y al registro, y guarda un ejemplo de respuesta **inventado** en `backend/test/fixtures` para su prueba
   de contrato.
8. Si el medio pide retirar algo, usa `takedown` o `suppress` y anota el motivo.

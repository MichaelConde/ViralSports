# ADR-002 · Noticias de medios externos con atribución y licencia

Estado: propuesta · diciembre 2026
Modifica: documento de arquitectura, sección 1 («Noticias: se escriben en este producto»).

## Contexto

Se quiere que la app muestre noticias de otros medios deportivos además de las propias, consultándolas desde la API
propia y siempre con la fuente original visible.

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

| Nivel (`contentPolicy`) | Qué se guarda y se muestra | Cuándo se puede usar |
|---|---|---|
| `link_only` | Titular, autor, fecha y enlace. | Siempre que los términos permitan enlazar. Es el nivel por defecto. |
| `snippet` | Lo anterior más el extracto que **el propio medio** publica en su feed, recortado a 300 caracteres como máximo. | Cuando los términos del feed o de la API lo permiten. |
| `full_text` | Texto completo. | Solo con una licencia explícita: API con licencia (por ejemplo The Guardian Open Platform, si sus condiciones vigentes lo cubren), contenido Creative Commons o acuerdo firmado con el medio o una agencia. |

En todos los niveles se muestran siempre el medio, el autor y el enlace a la nota original. El botón principal lleva a la
web del medio, que se abre en la pestaña del navegador del sistema (Custom Tabs o SFSafariViewController) para que el
lector vea el sitio del medio con su URL y su publicidad.

Para «transcribir» una noticia hay dos caminos legítimos:

1. **Licencia**: una fuente `full_text` con `licenseName` y `licenseUrl`.
2. **Nota propia**: un editor escribe su propia pieza con los hechos, cruzando varias fuentes, y enlaza las originales.
   Así trabaja una redacción y es lo que el documento de arquitectura ya prevé para las noticias propias. No vale
   parafrasear frase a frase un único artículo, ni con IA.

### Fuera de alcance

- Raspar o descargar el HTML de las páginas de artículos. El sistema solo usa lo que el medio sindica (feed o API).
- Traducir, resumir o reescribir contenido ajeno, salvo licencia que lo permita (`modificationsAllowed`).
- Mostrar fotos de terceros sin licencia que cubra imágenes. Sin ella, la tarjeta no lleva foto.
- WebView que enmarque la web del medio dentro de la app.
- ViralSportsNews.net: bloqueado por defecto (`NEWS_BLOCKED_HOSTS`), como fija la sección 9 del documento de arquitectura.

## Cómo lo aplica el código

Las reglas no dependen de que alguien se acuerde de ellas: están en el código, en la base y en las pruebas.

| Regla | Dónde se aplica | Prueba |
|---|---|---|
| Sin términos revisados no se activa una fuente | `activationProblems()` en la API y `CHECK enabled_requires_terms_review` en la base | `policy.test.ts`, `ingest.test.ts`, `api.test.ts` |
| Texto completo e imágenes solo con licencia | `activationProblems()` y dos `CHECK` en la base | `policy.test.ts`, `api.test.ts` |
| Lo que la licencia no cubre no se guarda | `applyPolicy()` antes de insertar | `policy.test.ts`, `ingest.test.ts` |
| Si la licencia se endurece, lo guardado se recorta al momento | `fieldsToPurge()` y `purgeFields()` en el PATCH; `gateForDisplay()` al servir | `api.test.ts` |
| La API ni siquiera pide el cuerpo sin licencia | `GuardianAdapter.buildUrl()` | `adapters-contract.test.ts` |
| Extracto de 300 caracteres como máximo | `SNIPPET_HARD_CAP` y `CHECK max_excerpt_chars` | `policy.test.ts` |
| Atribución y enlace siempre presentes | `toPublicArticle()`: `originalUrl` y `attribution` son obligatorios | `api.test.ts`, test de widgets |
| robots.txt, Crawl-delay e identificación honesta | `PoliteFetcher` | `polite-fetcher.test.ts` |
| Una consulta por fuente e intervalo (mínimo 5 min), sea cual sea el número de usuarios | `next_poll_at` y `CHECK min_poll_interval_s >= 300` | `ingest.test.ts` (21 llamadas, 1 petición) |
| GET condicional (ETag, Last-Modified) | `PoliteFetcher.get()` | `polite-fetcher.test.ts`, `ingest.test.ts` |
| Claves solo en el servidor, nunca en la base, los logs ni las respuestas | `apiKeyEnv` guarda el nombre de la variable; `redactUrl()` y `redactSecretsInText()` | `api.test.ts` (busca la clave en respuestas y tablas), `text.test.ts` |
| Retirada a petición del medio, sin que la pieza vuelva | `takedown` y `suppress` con lápida en `external_article_suppressed` | `api.test.ts`, `ingest.test.ts` |
| Las piezas externas caducan | `retention_days` y `purgeExpired()` | `ingest.test.ts` |
| Modo comercial: fuera las fuentes que no lo permiten | `APP_COMMERCIAL_MODE` | `policy.test.ts`, `ingest.test.ts` |
| Texto plano, nunca HTML (RNF-11) | `htmlToText()` al guardar; `Text` en Flutter | `text.test.ts`, `ingest.test.ts` |

## Requisitos nuevos

- **RF-20.** El administrador da de alta una fuente con su nivel, la URL de sus términos y la fecha en que los revisó.
- **RF-21.** Las noticias externas aparecen en el inicio y en la ficha del equipo con la etiqueta «Medio externo», el medio, el autor y el enlace.
- **RF-22.** Tocar una noticia externa abre la pantalla de lectura si hay extracto o licencia, y la web del medio si solo hay titular.
- **RF-23.** El administrador retira una fuente entera o una pieza; lo retirado desaparece de la app y no vuelve a entrar.
- **RF-24.** La app tiene una página «Fuentes y créditos» con los medios usados y sus licencias (`GET /v1/sources`).
- **RNF-15.** Ningún extracto supera 300 caracteres, y sin licencia no se guarda cuerpo ni imagen.
- **RNF-16.** Cada fuente se consulta como mucho una vez por intervalo (mínimo 5 minutos), respetando robots.txt.
- **RNF-17.** Los términos de cada fuente se revisan al menos una vez al año (`termsReviewDue` en el panel).

## API

Lectura pública, sin cuenta:

| Método | Ruta | Uso |
|---|---|---|
| GET | `/v1/external-news?team=&limit=&cursor=` | Lista paginada (por fecha), con filtro opcional por equipo |
| GET | `/v1/external-news/:id` | Una noticia |
| GET | `/v1/sources` | Fuentes activas y sus licencias |

Administración (rol `admin`):

| Método | Ruta | Uso |
|---|---|---|
| GET | `/v1/admin/sources` | Fuentes con `activationProblems`, `termsReviewDue` y `apiKeyConfigured` |
| POST | `/v1/admin/sources` | Alta; 422 con los motivos si no se puede activar |
| PATCH | `/v1/admin/sources/:id` | Cambio parcial; recorta lo guardado si la licencia se endurece |
| POST | `/v1/admin/sources/:id/takedown` | Desactiva y borra todo lo de la fuente (`{ "reason": "..." }`) |
| POST | `/v1/admin/sources/:id/poll` | Consulta manual; 429 con `Retry-After` si es pronto |
| GET | `/v1/admin/sources/:id/polls` | Registro de consultas: peticiones, nuevas, descartadas, errores |
| POST | `/v1/admin/external-news/:id/suppress` | Retira una pieza (`{ "reason": "..." }`) |

Ejemplo de respuesta pública:

```json
{
  "id": "7d1c1d6e-…",
  "kind": "external",
  "contentMode": "snippet",
  "title": "El Atlético Ribera gana el derbi en el último minuto",
  "excerpt": "Un gol de cabeza en el descuento dio la victoria al Atlético Ribera…",
  "body": null,
  "author": "Ana Ruiz",
  "imageUrl": null,
  "language": "es",
  "publishedAt": "2026-12-17T09:30:00.000Z",
  "originalUrl": "https://diario-ejemplo.test/deportes/ribera-derbi?id=42",
  "source": { "slug": "diario-ejemplo", "name": "Diario Ejemplo", "homepageUrl": "https://diario-ejemplo.test/" },
  "attribution": { "text": "Fuente: Diario Ejemplo · Ana Ruiz", "licenseName": null, "licenseUrl": null, "modificationsAllowed": false },
  "teams": [{ "id": "…", "slug": "atletico-ribera", "name": "Atlético Ribera" }]
}
```

## Cómo añadir un medio

1. Busca si el medio ofrece **API con licencia** o **feed RSS/Atom**. Si solo hay web, no se añade: no se raspa.
2. Lee sus términos. Anota en `termsNotes` qué permiten: enlazar, extracto, texto completo, imágenes, uso comercial,
   atribución exigida y límites de peticiones.
3. Elige el nivel más bajo que cubra lo que quieres mostrar. Ante la duda, `link_only` o `snippet`.
4. Si es una API, guarda la clave en el entorno del servidor y pon solo el **nombre** de la variable en `apiKeyEnv`.
5. Da de alta la fuente desactivada, comprueba `activationProblems` y actívala con `termsReviewedAt`.
6. Si el medio necesita un formato nuevo, escribe un adaptador (`SourceAdapter`), añade su `kind` a la migración y al
   registro, y guarda un ejemplo de respuesta **inventado** en `test/fixtures` para su prueba de contrato.
7. Si el medio pide retirar algo, usa `takedown` o `suppress` y anota el motivo.

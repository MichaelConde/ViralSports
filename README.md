# ViralSports

App móvil compañera (Android e iOS) de noticias deportivas, en español: noticias de cada equipo escritas por sus
editores, noticias de otros medios **con la fuente siempre visible y solo lo que permite su licencia**, resultados con
marcador en vivo y un foro por equipo. Proyecto personal.

- Arquitectura, modelo de datos, rutas y matriz de requisitos: [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md)
- Medios externos y derechos de autor: [docs/ADR-002-noticias-externas.md](docs/ADR-002-noticias-externas.md)
- Estado del trabajo y contrato detallado de la API: [docs/CONTINUIDAD.md](docs/CONTINUIDAD.md)

```
backend/            API + worker: Node 22, TypeScript, Fastify 5, Postgres (PGlite en pruebas y desarrollo)
  load/             prueba de carga k6 de RNF-01
app/                Flutter 3.50 (material_ui, Riverpod 3, go_router, drift)
  .maestro/         los cinco recorridos de aceptación
docs/               arquitectura, ADR-002 y documento de continuidad
docker-compose.yml  Postgres 17 + API + worker (+ proveedor simulado en el perfil «ensayo»)
docs/historico/     módulo ADR-002 original (noticias-externas/), ya fusionado en backend/ y app/: solo referencia
encender.cmd        enciende backend + emulador Android + app (lógica en scripts/viralsports.ps1)
apagar.cmd          lo apaga todo
```

## Usarla en este ordenador (encender y apagar)

Doble clic en **`encender.cmd`** (o desde una terminal en la raíz del proyecto):

```
.\encender.cmd
```

Deja el backend en una ventana minimizada «ViralSports - backend», abre el emulador `viralsports_api36` y la app.
La primera vez crea `backend\.env` a partir de `.env.example` y carga los datos de ejemplo. Lo que ya esté encendido
lo deja como está, así que se puede repetir sin problema. Desde apagado tarda unos 15 s (el emulador guarda su estado
al cerrarse); la primera vez, alrededor de un minuto.

Para apagarlo todo, doble clic en **`apagar.cmd`** (o `.\apagar.cmd`). Cerrar la ventana del backend o la del
emulador también los apaga.

| Opción | Qué hace |
|---|---|
| `.\encender.cmd -DatosReales` | Equipos, marcadores y noticias **reales**, en una base aparte (`backend\.data\real`). La primera vez pide aceptar los términos de OpenLigaDB y ESPN. Con el backend apagado. |
| `.\encender.cmd -DatosDeEjemplo` | Borra los datos locales (`backend\.data\dev`) y vuelve a cargar los de ejemplo. Con el backend apagado. |

Necesita Node 22, el Android SDK en `C:\Users\micha\develop\android-sdk` (o `ANDROID_HOME`) con el AVD
`viralsports_api36`, y el APK `app\build\app\outputs\flutter-apk\app-debug.apk`. Si el APK del emulador no coincide
con ese, lo reinstala: solo el build debug puede hablar por HTTP con el backend local. Las cuentas de ejemplo están en
`backend/scripts/seed.ts` y su contraseña es `SEED_PASSWORD` de `backend\.env`.

Con `-DatosReales`, los marcadores (Premier, Champions, Europa League y Bundesliga) salen de
[OpenLigaDB](https://www.openligadb.de), con licencia ODbL 1.0; los de LaLiga, Serie A y Ligue 1, de
[football-data.org](https://www.football-data.org) si hay `FOOTBALL_DATA_TOKEN` en `backend\.env`; y las noticias, de los feeds RSS de ESPN.com, en inglés. De la
NBA, la NFL, la MLB y la NHL hay equipos y noticias, pero aún no marcadores.

Los equipos, noticias y medios de los datos de demostración son **ficticios**. La app nunca llama a los medios ni a
football-data.org: lo hace el servidor, y las claves solo viven en su entorno.

## Arrancar el backend

### Sin Docker (desarrollo)

Necesita Node 22. Usa Postgres embebido (PGlite) en `backend/.data/`, con el worker dentro de la API.

```powershell
cd backend
npm install
Copy-Item .env.example .env
npm run seed            # datos ficticios; contraseña de las cuentas = SEED_PASSWORD de .env
npm run mock:provider   # opcional, en otra terminal: marcadores y feed ficticios en http://localhost:4010
npm run dev             # API en http://localhost:3000/v1
```

Para que el worker use el proveedor simulado, pon en `backend/.env` `FOOTBALL_DATA_BASE_URL=http://localhost:4010/v4` y
un `FOOTBALL_DATA_TOKEN` cualquiera de al menos 10 caracteres. Sin token, el worker no consulta marcadores y todo funciona
con partidos manuales.

Cuentas de demostración (`scripts/seed.ts`): `admin@viralsports.test`, `editora.ribera@viralsports.test` (editora del
Atlético Ribera), `editor.halcones@viralsports.test` (editor de los Halcones) y `aficionada@viralsports.test`.

### Con Docker

```powershell
Copy-Item backend/.env.example backend/.env    # y ajusta lo que haga falta
docker compose up -d --build
docker compose run --rm api node dist/scripts/seed.js
```

Ensayo completo sin claves reales ni cupo (proveedor y feed simulados, `backend/ensayo.env`):

```powershell
$env:VIRALSPORTS_ENV_FILE = "./backend/ensayo.env"; docker compose --profile ensayo up -d --build
```

```powershell
$env:VIRALSPORTS_ENV_FILE = "./backend/ensayo.env"; docker compose --profile ensayo run --rm api node dist/scripts/seed.js
```

La API queda en `http://localhost:3000/v1` (`API_PORT` para cambiar el puerto). Postgres no publica puerto. Para
producción, `NODE_ENV=production` exige Postgres, SMTP (`MAIL_TRANSPORT=smtp` y `SMTP_URL`), un `NEWS_USER_AGENT` con
una URL real y `WORKER_TICK_SECONDS` de 60 o más; si falta algo, la API no arranca y dice qué. Detalles en
[docs/ARQUITECTURA.md §8](docs/ARQUITECTURA.md#8-despliegue).

## Arrancar la app

Necesita Flutter 3.50 (Dart 3.14). Con la API en marcha:

```powershell
cd app
flutter pub get
flutter run --dart-define=API_ORIGIN=http://10.0.2.2:3000
```

`10.0.2.2` es el equipo visto desde el emulador de Android; en el simulador de iOS usa `http://localhost:3000`. El
tráfico sin TLS solo se permite en debug y solo hacia esas direcciones. Para un APK de prueba:
`flutter build apk --debug --dart-define=API_ORIGIN=http://10.0.2.2:3000`.

## Pruebas

| Qué | Cómo | Estado |
|---|---|---|
| API (vitest, PGlite, sin Docker) | `cd backend; npm test` | 140 en verde |
| App (unitarias y widgets) | `cd app; flutter analyze; flutter test` | sin avisos; 182 en verde |
| Recorridos de aceptación | `maestro test app/.maestro` con la semilla cargada (ver [su README](app/.maestro/README.md)) | 5/5 en emulador Android; falta iOS |
| Carga RNF-01 (p95 < 800 ms a 20 rps, 10 min) | `k6 run backend/load/k6-rnf01.js` contra el compose de ensayo | cumple (25-12-2026, en local): p95 7,5 ms ficha y 6,5 ms listados, 12 003 peticiones, 0 fallos |
| Clave fuera del binario (RNF-08) | `cd backend; npm run scan:artifact -- ../app/build/app/outputs/flutter-apk/app-debug.apk` | APK debug limpio |

## Derechos de autor

Citar la fuente no da derecho a copiar. Cada medio externo tiene un nivel según su licencia (solo enlace, extracto
breve del propio feed o texto completo con licencia explícita), siempre con el medio, el autor y el enlace a la nota
original, que se abre en el navegador del sistema. No se raspan webs ni se muestran fotos sin licencia. Todo se explica
en [ADR-002](docs/ADR-002-noticias-externas.md).

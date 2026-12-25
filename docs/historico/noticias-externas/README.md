# ViralSports · Noticias de medios externos

Módulo para que la app muestre noticias de otros medios desde la API propia, con la fuente siempre visible y
respetando la licencia de cada medio. La decisión y sus reglas están en [docs/ADR-002-noticias-externas.md](docs/ADR-002-noticias-externas.md).

```
backend/   API (Node 22, TypeScript, Fastify, Postgres) + worker de ingesta + pruebas
app/       Pantallas Flutter: tarjeta, lectura, atribución, cadenas en español y pruebas de widgets
docs/      ADR-002: derechos de autor, niveles de uso, requisitos y contrato de la API
```

## Backend

```bash
cd backend
npm install
cp .env.example .env                              # pon JWT_SECRET y, si usas la API del Guardian, GUARDIAN_API_KEY
npm run migrate
npm run sources:import -- sources.example.json    # se importan DESACTIVADAS hasta que revises sus términos
npm run dev                                       # API en http://localhost:3000
npm run worker                                    # ingesta cada 60 s (o: npm run worker:once desde cron)
npm test                                          # 60 pruebas con Postgres embebido (PGlite), sin Docker
```

`DATABASE_URL` acepta `postgres://…` para producción y `pglite://carpeta` para desarrollo local sin instalar Postgres.

## App Flutter

Copia `app/lib/features/external_news`, `app/lib/l10n/app_es.arb` y `app/l10n.yaml` en la app, añade las dependencias
de `app/pubspec.yaml` que falten y ejecuta:

```bash
flutter pub get
flutter gen-l10n
flutter test test/features/external_news
```

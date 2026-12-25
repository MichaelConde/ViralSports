import { buildApp } from './app.js';
import { createMailer } from './auth/mailer.js';
import { createLogger, createWorker } from './bootstrap.js';
import { loadConfig } from './config.js';
import { connectDb } from './db/connect.js';
import { migrate } from './db/migrate.js';
import { systemClock } from './lib/clock.js';
import { createNewsIngest } from './modules/external-news/index.js';
import { getMatchView } from './modules/matches/match-repo.js';
import { MatchBus } from './realtime/match-bus.js';

const config = loadConfig();
const log = createLogger(config);
const db = await connectDb(config.DATABASE_URL);
await migrate(db);

const staleMs = config.LIVE_STALE_AFTER_SECONDS * 1000;
const bus = new MatchBus(
  db,
  (id) => getMatchView(db, id, systemClock.now(), staleMs),
  (err) => log.error({ err }, 'bus de partidos'),
);
await bus.start();

const newsIngest = createNewsIngest(config, db, systemClock);
const app = await buildApp({ config, db, clock: systemClock, mailer: createMailer(config), bus, newsIngest });

// Con PGlite (desarrollo) solo puede haber un proceso, así que el worker va dentro de la API.
const embeddedWorker = config.WORKER_IN_PROCESS || config.DATABASE_URL.startsWith('pglite://');
const worker = embeddedWorker ? createWorker(config, db, systemClock, log, newsIngest) : null;
worker?.start(config.WORKER_TICK_SECONDS * 1000);

const shutdown = async (signal: string) => {
  log.info({ signal }, 'cerrando');
  worker?.stop();
  await app.close();
  await bus.stop();
  await db.close();
  process.exit(0);
};
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

await app.listen({ host: config.HOST, port: config.PORT });

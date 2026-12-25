import { createLogger, createWorker } from './bootstrap.js';
import { loadConfig } from './config.js';
import { connectDb } from './db/connect.js';
import { migrate } from './db/migrate.js';
import { systemClock } from './lib/clock.js';
import { createNewsIngest } from './modules/external-news/index.js';

/** Worker como proceso aparte (producción con Postgres). Mismo código, mismo repositorio. */
const config = loadConfig();
const log = createLogger(config);
if (config.DATABASE_URL.startsWith('pglite://')) {
  throw new Error('Con PGlite el worker corre dentro de la API (npm run dev). Usa Postgres para separarlo.');
}
const db = await connectDb(config.DATABASE_URL);
await migrate(db);
const worker = createWorker(config, db, systemClock, log, createNewsIngest(config, db, systemClock));
worker.start(config.WORKER_TICK_SECONDS * 1000);
log.info({ tickSeconds: config.WORKER_TICK_SECONDS }, 'worker en marcha');

const shutdown = async () => {
  worker.stop();
  await db.close();
  process.exit(0);
};
process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());

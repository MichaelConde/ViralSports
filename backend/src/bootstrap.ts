import { createRequire } from 'node:module';
import pino from 'pino';
import { LOG_REDACT } from './app.js';
import type { Config } from './config.js';
import type { Db } from './db/db.js';
import type { Clock } from './lib/clock.js';
import type { IngestService } from './modules/external-news/index.js';
import { FootballDataClient } from './provider/football-data/client.js';
import { OpenLigaClient } from './provider/openligadb/client.js';
import { DbQuota } from './provider/quota.js';
import { Worker } from './worker/worker.js';

/** pino-pretty es dependencia de desarrollo: la imagen Docker (npm ci --omit=dev) no la trae. */
function prettyInstalled(): boolean {
  try {
    createRequire(import.meta.url).resolve('pino-pretty');
    return true;
  } catch {
    return false;
  }
}

export function createLogger(config: Config) {
  return pino({
    level: config.LOG_LEVEL,
    redact: LOG_REDACT,
    ...(config.NODE_ENV === 'development' && prettyInstalled() ? { transport: { target: 'pino-pretty' } } : {}),
  });
}

export function createWorker(config: Config, db: Db, clock: Clock, log: pino.Logger, news: IngestService) {
  const football = config.FOOTBALL_DATA_TOKEN
    ? new FootballDataClient(
        config.FOOTBALL_DATA_BASE_URL,
        config.FOOTBALL_DATA_TOKEN,
        new DbQuota(db, 'football-data', config.PROVIDER_MAX_PER_MINUTE),
        clock,
      )
    : null;
  if (!football) log.warn('FOOTBALL_DATA_TOKEN sin definir: no se consulta football-data.org');
  return new Worker({
    db,
    clock,
    log: log.child({ component: 'worker' }),
    football,
    openLiga: config.OPENLIGADB_ENABLED
      ? new OpenLigaClient(config.OPENLIGADB_BASE_URL, config.NEWS_USER_AGENT, new DbQuota(db, 'openligadb', 20), clock)
      : null,
    news,
    newsPerTick: config.NEWS_SOURCES_PER_TICK,
  });
}

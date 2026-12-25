import { loadConfig } from './config.js';
import { openDb } from './db/db.js';
import { migrate } from './db/migrate.js';
import { buildIngest } from './server.js';

/**
 * Worker de ingesta. `--once` para lanzarlo desde cron; sin argumentos, bucle cada 60 s.
 * Cada fuente se consulta como mucho una vez por su intervalo mínimo (≥ 5 min).
 */
const config = loadConfig();
const db = await openDb(config.databaseUrl);
await migrate(db);
const ingest = buildIngest({ db, config });

async function tick(): Promise<void> {
  const polls = await ingest.pollDue();
  for (const p of polls) {
    console.log(
      JSON.stringify({ msg: 'poll', source: p.sourceId, outcome: p.outcome, new: p.itemsNew, updated: p.itemsUpdated, requests: p.requestsMade, info: p.message }),
    );
  }
}

let lastPurge = 0;
async function maybePurge(): Promise<void> {
  if (Date.now() - lastPurge < 24 * 3_600_000) return;
  lastPurge = Date.now();
  const purged = await ingest.purgeExpired();
  console.log(JSON.stringify({ msg: 'retencion', purged }));
}

if (process.argv.includes('--once')) {
  await tick();
  await maybePurge();
  await db.close();
} else {
  let stopping = false;
  const stop = () => {
    stopping = true;
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  while (!stopping) {
    try {
      await tick();
      await maybePurge();
    } catch (err) {
      console.error(JSON.stringify({ msg: 'error en el worker', error: err instanceof Error ? err.message : String(err) }));
    }
    await new Promise((r) => setTimeout(r, 60_000));
  }
  await db.close();
}

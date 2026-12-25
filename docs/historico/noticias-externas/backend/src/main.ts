import { loadConfig } from './config.js';
import { openDb } from './db/db.js';
import { migrate } from './db/migrate.js';
import { buildApp } from './server.js';

const config = loadConfig();
const db = await openDb(config.databaseUrl);
await migrate(db);
const { app } = await buildApp({ db, config, logger: true });

const close = async () => {
  await app.close();
  await db.close();
  process.exit(0);
};
process.on('SIGINT', close);
process.on('SIGTERM', close);

await app.listen({ port: config.port, host: '0.0.0.0' });

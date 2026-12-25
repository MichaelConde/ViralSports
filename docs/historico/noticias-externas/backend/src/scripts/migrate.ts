import { loadConfig } from '../config.js';
import { openDb } from '../db/db.js';
import { migrate } from '../db/migrate.js';

const db = await openDb(loadConfig().databaseUrl);
const applied = await migrate(db);
console.log(applied.length ? `Migraciones aplicadas: ${applied.join(', ')}` : 'La base ya estaba al día.');
await db.close();

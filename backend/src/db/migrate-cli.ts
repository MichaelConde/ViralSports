import { loadConfig } from '../config.js';
import { connectDb } from './connect.js';
import { migrate } from './migrate.js';

const config = loadConfig();
const db = await connectDb(config.DATABASE_URL);
const applied = await migrate(db);
console.log(applied.length ? `Migraciones aplicadas: ${applied.join(', ')}` : 'Sin migraciones pendientes.');
await db.close();

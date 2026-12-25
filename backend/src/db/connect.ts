import type { Db } from './db.js';
import { PgDb } from './db.js';
import { PgliteDb } from './pglite-db.js';

/**
 * `postgres://…` → Postgres real.
 * `pglite://memory` → base en memoria; `pglite://./.data/dev` → PGlite en disco (desarrollo sin Docker).
 */
export async function connectDb(url: string): Promise<Db> {
  if (url.startsWith('pglite://')) {
    const target = url.slice('pglite://'.length);
    return PgliteDb.create(target === 'memory' ? undefined : target);
  }
  return new PgDb(url);
}

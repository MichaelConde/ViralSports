import { mkdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { assertChannel, type Db, type Queryable } from './db.js';

/**
 * Postgres embebido (WASM). Solo para pruebas y desarrollo local sin Docker.
 * `dataDir` undefined = en memoria (base desechable).
 */
export class PgliteDb implements Db {
  private constructor(private readonly pg: PGlite) {}

  static async create(dataDir?: string): Promise<PgliteDb> {
    // PGlite solo crea la última carpeta: con el proyecto recién copiado no existe `.data/` y fallaba con ENOENT.
    if (dataDir) mkdirSync(dataDir, { recursive: true });
    const pg = dataDir ? new PGlite(dataDir) : new PGlite();
    await pg.waitReady;
    return new PgliteDb(pg);
  }

  async query<T>(sql: string, params: unknown[] = []) {
    const res = await this.pg.query<T>(sql, params as unknown[]);
    return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
  }

  async tx<T>(fn: (q: Queryable) => Promise<T>): Promise<T> {
    return this.pg.transaction(async (tx) => {
      const q: Queryable = {
        query: async <R>(sql: string, params: unknown[] = []) => {
          const res = await tx.query<R>(sql, params as unknown[]);
          return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
        },
      };
      return fn(q);
    });
  }

  async listen(channel: string, onPayload: (payload: string) => void) {
    assertChannel(channel);
    const unlisten = await this.pg.listen(channel, onPayload);
    return async () => {
      await unlisten();
    };
  }

  /** Para ejecutar varias sentencias sin parámetros (migraciones). */
  async exec(sql: string) {
    await this.pg.exec(sql);
  }

  async close() {
    await this.pg.close();
  }
}

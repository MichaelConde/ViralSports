import { mkdirSync } from 'node:fs';
import pg from 'pg';
import { PGlite } from '@electric-sql/pglite';

/**
 * Contrato mínimo de acceso a datos. Lo cumplen Postgres real (pg) y PGlite (Postgres en WASM),
 * así las pruebas usan una base desechable sin Docker y producción usa un servidor normal.
 */
export interface Queryable {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
}

export interface Tx extends Queryable {
  /** Varias sentencias sin parámetros (migraciones). */
  exec(sql: string): Promise<void>;
}

export interface Db extends Tx {
  transaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

export async function openDb(url: string): Promise<Db> {
  if (url.startsWith('postgres://') || url.startsWith('postgresql://')) return pgDb(url);
  if (url === 'memory://') return pgliteDb(new PGlite());
  if (url.startsWith('pglite://')) {
    const dir = url.slice('pglite://'.length);
    mkdirSync(dir, { recursive: true });
    return pgliteDb(new PGlite(dir));
  }
  throw new Error('DATABASE_URL debe empezar por postgres://, pglite:// o memory://');
}

function pgDb(url: string): Db {
  const pool = new pg.Pool({ connectionString: url, max: 10 });
  return {
    async query(sql, params) {
      const r = await pool.query(sql, params as unknown[]);
      return { rows: r.rows };
    },
    async exec(sql) {
      await pool.query(sql);
    },
    async transaction(fn) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await fn({
          query: async (sql, params) => ({ rows: (await client.query(sql, params as unknown[])).rows }),
          exec: async (sql) => {
            await client.query(sql);
          },
        });
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

function pgliteDb(db: PGlite): Db {
  return {
    async query(sql, params) {
      const r = await db.query(sql, params as unknown[]);
      return { rows: r.rows as never[] };
    },
    async exec(sql) {
      await db.exec(sql);
    },
    transaction(fn) {
      return db.transaction((tx) =>
        fn({
          query: async (sql, params) => ({ rows: (await tx.query(sql, params as unknown[])).rows as never[] }),
          exec: async (sql) => {
            await tx.exec(sql);
          },
        }),
      );
    },
    close: () => db.close(),
  };
}

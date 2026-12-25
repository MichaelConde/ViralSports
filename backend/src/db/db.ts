import pg from 'pg';

/** Lo mínimo que necesita un repositorio: una consulta parametrizada. */
export interface Queryable {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[]; rowCount: number }>;
}

/**
 * Contrato de acceso a datos. Producción usa Postgres (`pg`); las pruebas y el modo
 * local usan PGlite, que es Postgres real compilado a WASM: mismo SQL, base desechable.
 */
export interface Db extends Queryable {
  tx<T>(fn: (q: Queryable) => Promise<T>): Promise<T>;
  /** LISTEN sobre un canal. Devuelve la función para dejar de escuchar. */
  listen(channel: string, onPayload: (payload: string) => void): Promise<() => Promise<void>>;
  close(): Promise<void>;
}

const CHANNEL_RE = /^[a-z_][a-z0-9_]*$/;
export function assertChannel(channel: string): void {
  if (!CHANNEL_RE.test(channel)) throw new Error(`Canal LISTEN no válido: ${channel}`);
}

export class PgDb implements Db {
  private readonly pool: pg.Pool;
  private listenerClient: pg.PoolClient | null = null;
  private readonly handlers = new Map<string, Set<(payload: string) => void>>();
  private closed = false;

  constructor(connectionString: string, max = 10) {
    this.pool = new pg.Pool({ connectionString, max, idleTimeoutMillis: 30_000 });
  }

  async query<T>(sql: string, params: unknown[] = []) {
    const res = await this.pool.query(sql, params as unknown[]);
    return { rows: res.rows as T[], rowCount: res.rowCount ?? 0 };
  }

  async tx<T>(fn: (q: Queryable) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const q: Queryable = {
        query: async <R>(sql: string, params: unknown[] = []) => {
          const res = await client.query(sql, params as unknown[]);
          return { rows: res.rows as R[], rowCount: res.rowCount ?? 0 };
        },
      };
      const result = await fn(q);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }

  async listen(channel: string, onPayload: (payload: string) => void) {
    assertChannel(channel);
    let set = this.handlers.get(channel);
    if (!set) {
      set = new Set();
      this.handlers.set(channel, set);
      const client = await this.ensureListener();
      await client.query(`LISTEN ${channel}`);
    }
    set.add(onPayload);
    return async () => {
      set!.delete(onPayload);
    };
  }

  /** Una conexión dedicada para LISTEN; se reabre sola si cae. */
  private async ensureListener(): Promise<pg.PoolClient> {
    if (this.listenerClient) return this.listenerClient;
    const client = await this.pool.connect();
    client.on('notification', (msg) => {
      const set = this.handlers.get(msg.channel);
      if (set && msg.payload !== undefined) for (const h of set) h(msg.payload);
    });
    client.on('error', () => {
      this.listenerClient = null;
      client.release(true);
      if (!this.closed) setTimeout(() => void this.relisten(), 2_000);
    });
    this.listenerClient = client;
    return client;
  }

  private async relisten() {
    try {
      const client = await this.ensureListener();
      for (const channel of this.handlers.keys()) await client.query(`LISTEN ${channel}`);
    } catch {
      if (!this.closed) setTimeout(() => void this.relisten(), 5_000);
    }
  }

  async close() {
    this.closed = true;
    this.listenerClient?.release();
    this.listenerClient = null;
    await this.pool.end();
  }
}

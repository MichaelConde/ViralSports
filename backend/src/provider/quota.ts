import type { Db } from '../db/db.js';

export class QuotaExceededError extends Error {
  constructor(readonly provider: string) {
    super(`Cupo local agotado para ${provider}`);
    this.name = 'QuotaExceededError';
  }
}

/**
 * Limitador de ventana deslizante guardado en Postgres (RNF-05).
 * Cada llamada reserva una fila en `provider_calls` ANTES de salir a la red, bajo un candado
 * de transacción: aunque arranquen dos workers por error, entre los dos no pasan del cupo.
 * Los clientes de la app nunca llegan aquí: solo el worker llama al proveedor.
 */
export class DbQuota {
  constructor(
    private readonly db: Db,
    private readonly provider: string,
    private readonly maxPerMinute: number,
  ) {}

  async reserve(endpoint: string, now: Date): Promise<number> {
    return this.db.tx(async (q) => {
      await q.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`quota:${this.provider}`]);
      const { rows } = await q.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM provider_calls
          WHERE provider = $1 AND called_at > $2::timestamptz - interval '60 seconds'`,
        [this.provider, now],
      );
      if ((rows[0]?.n ?? 0) >= this.maxPerMinute) throw new QuotaExceededError(this.provider);
      const { rows: inserted } = await q.query<{ id: string }>(
        'INSERT INTO provider_calls (provider, endpoint, called_at) VALUES ($1, $2, $3) RETURNING id',
        [this.provider, endpoint, now],
      );
      return Number(inserted[0]!.id);
    });
  }

  async complete(callId: number, status: number | null, ok: boolean): Promise<void> {
    await this.db.query('UPDATE provider_calls SET status = $2, ok = $3 WHERE id = $1', [callId, status, ok]);
  }

  async usedInLastMinute(now: Date): Promise<number> {
    const { rows } = await this.db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM provider_calls WHERE provider = $1 AND called_at > $2::timestamptz - interval '60 seconds'`,
      [this.provider, now],
    );
    return rows[0]?.n ?? 0;
  }
}

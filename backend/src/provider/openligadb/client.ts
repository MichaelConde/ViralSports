import type { Clock } from '../../lib/clock.js';
import type { DbQuota } from '../quota.js';

export class OpenLigaHttpError extends Error {
  constructor(
    readonly status: number,
    readonly endpoint: string,
  ) {
    super(`OpenLigaDB respondió ${status} en ${endpoint}`);
    this.name = 'OpenLigaHttpError';
  }
}

export type OpenLigaFetch = (url: string, init: RequestInit) => Promise<Response>;

const MAX_PAUSE_MS = 30 * 60_000;

/**
 * Cliente de OpenLigaDB (sin clave). Sigue su «uso justo»: User-Agent identificable, una sola consulta central
 * para todos los usuarios y esperas crecientes ante 429, 5xx o caídas de red.
 */
export class OpenLigaClient {
  private pausedUntil = 0;
  private failures = 0;

  constructor(
    private readonly baseUrl: string,
    private readonly userAgent: string,
    private readonly quota: DbQuota,
    private readonly clock: Clock,
    private readonly fetchFn: OpenLigaFetch = (url, init) => fetch(url, init),
  ) {}

  season(league: string, season: number): Promise<unknown> {
    return this.get(`/getmatchdata/${encodeURIComponent(league)}/${season}`);
  }

  round(league: string, season: number, round: number): Promise<unknown> {
    return this.get(`/getmatchdata/${encodeURIComponent(league)}/${season}/${round}`);
  }

  /** Consulta barata: solo si cambia se vuelve a pedir la jornada entera. */
  async lastChange(league: string, season: number, round: number): Promise<string> {
    return String(await this.get(`/getlastchangedate/${encodeURIComponent(league)}/${season}/${round}`));
  }

  table(league: string, season: number): Promise<unknown> {
    return this.get(`/getbltable/${encodeURIComponent(league)}/${season}`);
  }

  private async get(endpoint: string): Promise<unknown> {
    const now = this.clock.now();
    if (now.getTime() < this.pausedUntil) throw new OpenLigaHttpError(429, endpoint);
    const callId = await this.quota.reserve(endpoint, now);
    let status: number | null = null;
    let ok = false;
    try {
      const res = await this.fetchFn(`${this.baseUrl}${endpoint}`, {
        headers: { Accept: 'application/json', 'User-Agent': this.userAgent },
        signal: AbortSignal.timeout(15_000),
      });
      status = res.status;
      if (!res.ok) throw new OpenLigaHttpError(res.status, endpoint);
      const body: unknown = await res.json();
      ok = true;
      this.failures = 0;
      return body;
    } catch (err) {
      const retry = status === null || status === 429 || status >= 500;
      if (retry) {
        this.pausedUntil = now.getTime() + Math.min(60_000 * 2 ** this.failures, MAX_PAUSE_MS);
        this.failures++;
      }
      throw err;
    } finally {
      await this.quota.complete(callId, status, ok);
    }
  }
}

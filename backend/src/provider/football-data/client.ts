import type { Clock } from '../../lib/clock.js';
import type { DbQuota } from '../quota.js';
import type { FdMatchesResponse, FdStandingsResponse } from './types.js';

export class ProviderHttpError extends Error {
  constructor(
    readonly status: number,
    readonly endpoint: string,
  ) {
    // Nunca se incluye el token ni las cabeceras: solo la ruta y el código.
    super(`football-data.org respondió ${status} en ${endpoint}`);
    this.name = 'ProviderHttpError';
  }
}

export type FetchFn = (url: string, init: RequestInit) => Promise<Response>;

/**
 * Cliente de football-data.org v4. La clave va en la cabecera X-Auth-Token, nunca en la URL
 * (así no aparece en logs de proxies) y nunca se devuelve a la app (RNF-08).
 */
export class FootballDataClient {
  private pausedUntil = 0;

  constructor(
    private readonly baseUrl: string,
    private readonly token: string,
    private readonly quota: DbQuota,
    private readonly clock: Clock,
    private readonly fetchFn: FetchFn = (url, init) => fetch(url, init),
  ) {}

  async matches(params: { competitions: string[]; dateFrom: string; dateTo: string }): Promise<FdMatchesResponse> {
    const qs = new URLSearchParams({
      competitions: params.competitions.join(','),
      dateFrom: params.dateFrom,
      dateTo: params.dateTo,
    });
    return this.get<FdMatchesResponse>(`/matches?${qs}`);
  }

  /** Temporada completa de una competición: `/matches` solo admite tramos de 10 días. */
  async season(competitionCode: string): Promise<FdMatchesResponse> {
    return this.get<FdMatchesResponse>(`/competitions/${encodeURIComponent(competitionCode)}/matches`);
  }

  async standings(competitionCode: string): Promise<FdStandingsResponse> {
    return this.get<FdStandingsResponse>(`/competitions/${encodeURIComponent(competitionCode)}/standings`);
  }

  private async get<T>(endpoint: string): Promise<T> {
    const now = this.clock.now();
    if (now.getTime() < this.pausedUntil) throw new ProviderHttpError(429, endpoint);
    const callId = await this.quota.reserve(endpoint, now);
    let status: number | null = null;
    try {
      const res = await this.fetchFn(`${this.baseUrl}${endpoint}`, {
        headers: { 'X-Auth-Token': this.token, Accept: 'application/json' },
        signal: AbortSignal.timeout(10_000),
      });
      status = res.status;
      // Si el proveedor dice que no queda cupo, se respeta su reloj además del nuestro.
      const available = res.headers.get('x-requests-available-minute');
      const resetSeconds = Number(res.headers.get('x-requestcounter-reset') ?? '60');
      if (res.status === 429 || available === '0') {
        this.pausedUntil = now.getTime() + Math.max(resetSeconds, 1) * 1000;
      }
      if (!res.ok) throw new ProviderHttpError(res.status, endpoint);
      return (await res.json()) as T;
    } finally {
      await this.quota.complete(callId, status, status !== null && status >= 200 && status < 300);
    }
  }
}

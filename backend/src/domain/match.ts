/**
 * Modelo canónico de partido. Es común a todos los deportes; lo específico va en `detail`.
 * Si mañana cambia el proveedor, solo cambia el mapeo hacia este modelo.
 */
export const MATCH_STATUSES = ['scheduled', 'live', 'finished', 'postponed', 'cancelled'] as const;
export type MatchStatus = (typeof MATCH_STATUSES)[number];

export type MatchSource = 'provider' | 'editor';

export interface FootballGoal {
  minute: number | null;
  side: 1 | 2;
  scorer: string | null;
  kind: 'regular' | 'own' | 'penalty';
}

/** Detalle de fútbol con fuente automática. */
export interface FootballDetail {
  kind: 'football';
  minute: number | null;
  injuryTime: number | null;
  period: 'first_half' | 'half_time' | 'second_half' | 'extra_time' | 'penalties' | null;
  halfTime: { score1: number | null; score2: number | null } | null;
  penalties: { score1: number | null; score2: number | null } | null;
  goals: FootballGoal[];
}

/** Detalle mínimo que un editor puede cargar a mano en cualquier deporte. */
export interface ManualDetail {
  kind: 'manual';
  minute: number | null;
  period: string | null; // "3.er cuarto", "Set 2", "Entrada 7"…
}

export type MatchDetail = FootballDetail | ManualDetail;

/** Estado normalizado que produce un adaptador de proveedor. */
export interface ProviderMatchState {
  status: MatchStatus;
  score1: number | null;
  score2: number | null;
  detail: MatchDetail | null;
}

export interface StalenessInput {
  status: MatchStatus;
  source: MatchSource;
  stale: boolean;
  updatedAt: Date;
}

/**
 * Un dato es "viejo" si el worker marcó fallo o si un partido en juego del proveedor
 * lleva más de `maxAgeMs` sin confirmarse (por ejemplo, el worker se detuvo).
 * Nunca se oculta el dato: se muestra el último valor con aviso (RF-10).
 */
export function isStale(m: StalenessInput, now: Date, maxAgeMs: number): boolean {
  if (m.stale) return true;
  return m.status === 'live' && m.source === 'provider' && now.getTime() - m.updatedAt.getTime() > maxAgeMs;
}

export interface MatchScoreFields {
  status: MatchStatus;
  score1: number | null;
  score2: number | null;
  detail: MatchDetail | null;
}

/** JSON con claves ordenadas: `jsonb` de Postgres no conserva el orden en que se escribieron. */
export function stableStringify(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v ?? null);
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(',')}]`;
  const entries = Object.entries(v as Record<string, unknown>)
    .filter(([, value]) => value !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, value]) => `${JSON.stringify(k)}:${stableStringify(value)}`).join(',')}}`;
}

export function sameScoreState(a: MatchScoreFields, b: MatchScoreFields): boolean {
  return (
    a.status === b.status &&
    a.score1 === b.score1 &&
    a.score2 === b.score2 &&
    stableStringify(a.detail) === stableStringify(b.detail)
  );
}

/** Un partido "pide" consulta al proveedor si está en juego o a punto de empezar. */
export function needsLivePolling(status: MatchStatus, kickoffAt: Date, now: Date): boolean {
  if (status === 'live') return true;
  if (status !== 'scheduled') return false;
  const diff = kickoffAt.getTime() - now.getTime();
  return diff <= 5 * 60_000 && diff >= -3 * 60 * 60_000;
}

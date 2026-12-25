import type { FootballDetail, FootballGoal, MatchStatus, ProviderMatchState } from '../../domain/match.js';
import type { FdMatch, FdStandingsResponse, FdTeam } from './types.js';

export class ProviderContractError extends Error {
  constructor(message: string) {
    super(`Contrato football-data.org roto: ${message}`);
    this.name = 'ProviderContractError';
  }
}

const STATUS_MAP: Record<string, MatchStatus> = {
  SCHEDULED: 'scheduled',
  TIMED: 'scheduled',
  IN_PLAY: 'live',
  PAUSED: 'live', // descanso
  LIVE: 'live',
  FINISHED: 'finished',
  AWARDED: 'finished',
  POSTPONED: 'postponed',
  SUSPENDED: 'postponed',
  CANCELLED: 'cancelled',
};

export function mapStatus(status: string): MatchStatus {
  const mapped = STATUS_MAP[status];
  if (!mapped) throw new ProviderContractError(`estado desconocido "${status}"`);
  return mapped;
}

function toInt(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return Math.trunc(v);
  if (typeof v === 'string' && /^\d+/.test(v)) return parseInt(v, 10);
  return null;
}

export interface NormalizedTeam {
  providerRef: string;
  name: string;
  shortName: string;
}

export interface NormalizedMatch {
  providerRef: string;
  competitionCode: string;
  kickoffAt: Date;
  home: NormalizedTeam;
  away: NormalizedTeam;
  state: ProviderMatchState;
}

export function normalizeTeam(t: FdTeam): NormalizedTeam {
  if (typeof t?.id !== 'number') throw new ProviderContractError('equipo sin id');
  const name = (t.name ?? t.shortName ?? t.tla ?? `Equipo ${t.id}`).trim();
  return { providerRef: String(t.id), name, shortName: (t.shortName ?? t.tla ?? name).trim().slice(0, 30) };
}

/**
 * SCHEDULED a las 00:00 UTC = la jornada está fijada pero la hora no (con hora confirmada pasa a TIMED).
 * No se guarda: la app enseñaría una hora inventada y, en América, el día anterior.
 */
export function hasConfirmedKickoff(m: FdMatch): boolean {
  return !(m?.status === 'SCHEDULED' && /T00:00(:00)?Z$/.test(m.utcDate ?? ''));
}

/** football-data.org → modelo canónico. El local va primero (orden de lectura en fútbol). */
export function mapMatch(m: FdMatch): NormalizedMatch {
  if (typeof m?.id !== 'number') throw new ProviderContractError('partido sin id');
  if (!m.utcDate || Number.isNaN(Date.parse(m.utcDate))) throw new ProviderContractError(`fecha no válida en ${m.id}`);
  if (!m.score?.fullTime) throw new ProviderContractError(`sin marcador en ${m.id}`);
  if (!m.competition?.code) throw new ProviderContractError(`sin competición en ${m.id}`);

  const status = mapStatus(m.status);
  const home = normalizeTeam(m.homeTeam);
  const away = normalizeTeam(m.awayTeam);
  // En v4, fullTime lleva el marcador actual también durante el partido.
  const hasScore = status === 'live' || status === 'finished';
  const score1 = hasScore ? toInt(m.score.fullTime.home) ?? 0 : null;
  const score2 = hasScore ? toInt(m.score.fullTime.away) ?? 0 : null;

  let detail: FootballDetail | null = null;
  if (status === 'live' || status === 'finished') {
    const goals: FootballGoal[] = (m.goals ?? [])
      .filter((g) => g?.team && typeof g.team.id === 'number')
      .map((g) => ({
        minute: toInt(g.minute),
        side: String(g.team!.id) === home.providerRef ? 1 : 2,
        scorer: g.scorer?.name ?? null,
        kind: g.type === 'OWN' ? 'own' : g.type === 'PENALTY' ? 'penalty' : 'regular',
      }));
    detail = {
      kind: 'football',
      minute: status === 'live' ? toInt(m.minute) : null,
      injuryTime: status === 'live' ? toInt(m.injuryTime) : null,
      period: status !== 'live' ? null : m.status === 'PAUSED' ? 'half_time' : periodFromDuration(m.score.duration),
      halfTime: m.score.halfTime
        ? { score1: toInt(m.score.halfTime.home), score2: toInt(m.score.halfTime.away) }
        : null,
      penalties:
        m.score.penalties && (m.score.penalties.home !== null || m.score.penalties.away !== null)
          ? { score1: toInt(m.score.penalties.home), score2: toInt(m.score.penalties.away) }
          : null,
      goals,
    };
  }

  return {
    providerRef: String(m.id),
    competitionCode: m.competition.code,
    kickoffAt: new Date(m.utcDate),
    home,
    away,
    state: { status, score1, score2, detail },
  };
}

function periodFromDuration(duration: string | null | undefined): FootballDetail['period'] {
  if (duration === 'EXTRA_TIME') return 'extra_time';
  if (duration === 'PENALTY_SHOOTOUT') return 'penalties';
  return null;
}

export interface NormalizedStanding {
  team: NormalizedTeam;
  position: number;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  pointsFor: number;
  pointsAgainst: number;
  points: number;
  form: string | null;
}

export function mapStandings(r: FdStandingsResponse): { season: string; rows: NormalizedStanding[] } {
  const total = r.standings?.find((s) => s.type === 'TOTAL');
  if (!total) throw new ProviderContractError('clasificación sin tabla TOTAL');
  if (!r.season?.startDate || !r.season?.endDate) throw new ProviderContractError('clasificación sin temporada');
  const season = `${r.season.startDate.slice(0, 4)}-${r.season.endDate.slice(0, 4)}`;
  return {
    season,
    rows: total.table.map((row) => ({
      team: normalizeTeam(row.team),
      position: row.position,
      played: row.playedGames,
      won: row.won,
      drawn: row.draw,
      lost: row.lost,
      pointsFor: row.goalsFor,
      pointsAgainst: row.goalsAgainst,
      points: row.points,
      form: row.form ?? null,
    })),
  };
}

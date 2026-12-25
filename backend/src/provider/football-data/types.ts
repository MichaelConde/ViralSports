/**
 * Forma (parcial) de la respuesta de football-data.org v4. Solo lo que usamos; todo lo
 * demás se ignora. El contrato se fija con un JSON de ejemplo en test/fixtures.
 */
export interface FdScorePair {
  home: number | null;
  away: number | null;
}

export interface FdTeam {
  id: number;
  name: string | null;
  shortName?: string | null;
  tla?: string | null;
}

export interface FdGoal {
  minute?: number | null;
  injuryTime?: number | null;
  type?: string | null; // REGULAR | OWN | PENALTY
  team?: { id: number } | null;
  scorer?: { name?: string | null } | null;
}

export interface FdMatch {
  id: number;
  utcDate: string;
  status: string;
  minute?: number | string | null;
  injuryTime?: number | null;
  lastUpdated?: string;
  competition: { id: number; code: string; name: string };
  homeTeam: FdTeam;
  awayTeam: FdTeam;
  score: {
    winner?: string | null;
    duration?: string | null;
    fullTime: FdScorePair;
    halfTime?: FdScorePair | null;
    penalties?: FdScorePair | null;
  };
  goals?: FdGoal[];
}

export interface FdMatchesResponse {
  matches: FdMatch[];
}

export interface FdStandingRow {
  position: number;
  team: FdTeam;
  playedGames: number;
  form?: string | null;
  won: number;
  draw: number;
  lost: number;
  points: number;
  goalsFor: number;
  goalsAgainst: number;
}

export interface FdStandingsResponse {
  competition: { code: string };
  season: { startDate: string; endDate: string };
  standings: { type: string; table: FdStandingRow[] }[];
}

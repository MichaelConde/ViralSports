import { z } from 'zod';
import type { FootballGoal, MatchStatus } from '../../domain/match.js';
import type { NormalizedMatch, NormalizedStanding, NormalizedTeam } from '../football-data/mapper.js';

/** Solo lo que usamos. Los escudos (`teamIconUrl`) se ignoran a propósito: la ODbL no los cubre. */
const Team = z.object({ teamId: z.number(), teamName: z.string(), shortName: z.string().nullish() });
const Match = z.object({
  matchID: z.number(),
  matchDateTimeUTC: z.string().refine((v) => !Number.isNaN(Date.parse(v)), 'fecha no válida'),
  matchIsFinished: z.boolean(),
  group: z.object({ groupOrderID: z.number() }),
  team1: Team,
  team2: Team,
  matchResults: z
    .array(z.object({ resultTypeKind: z.string().nullish(), pointsTeam1: z.number().nullable(), pointsTeam2: z.number().nullable() }))
    .default([]),
  goals: z
    .array(
      z.object({
        scoreTeam1: z.number().nullable(),
        scoreTeam2: z.number().nullable(),
        matchMinute: z.number().nullish(),
        goalGetterName: z.string().nullish(),
        isPenalty: z.boolean().nullish(),
        isOwnGoal: z.boolean().nullish(),
      }),
    )
    .default([]),
});
type RawMatch = z.infer<typeof Match>;

const Row = z.object({
  teamInfoId: z.number(),
  teamName: z.string(),
  shortName: z.string().nullish(),
  points: z.number(),
  goals: z.number(),
  opponentGoals: z.number(),
  matches: z.number(),
  won: z.number(),
  draw: z.number(),
  lost: z.number(),
});

/** Pasado este tiempo desde el inicio, un partido sin cerrar ya no se considera en juego. */
const LIVE_WINDOW_MS = 3 * 3_600_000;

export interface OpenLigaMatch extends NormalizedMatch {
  round: number;
}

/** Temporada de OpenLigaDB: el año en que empieza (julio a junio). */
export function seasonOf(now: Date): number {
  return now.getUTCMonth() >= 6 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
}

function team(t: z.infer<typeof Team>): NormalizedTeam {
  const name = t.teamName.trim();
  return { providerRef: String(t.teamId), name, shortName: (t.shortName?.trim() || name).slice(0, 30) };
}

function result(m: RawMatch, kind: string) {
  const r = m.matchResults.find((x) => x.resultTypeKind === kind);
  return r ? { score1: r.pointsTeam1, score2: r.pointsTeam2 } : null;
}

/** OpenLigaDB no dice «en juego»: se deduce de la hora de inicio y de que nadie lo haya cerrado. */
function statusOf(m: RawMatch, now: Date): MatchStatus {
  if (m.matchIsFinished) return 'finished';
  const elapsed = now.getTime() - Date.parse(m.matchDateTimeUTC);
  if (elapsed < 0) return 'scheduled';
  if (elapsed <= LIVE_WINDOW_MS) return 'live';
  // Pasaron horas y nadie lo cerró: si hay resultado final vale; si no, no se sabe y no se afirma nada.
  return result(m, 'After90Minutes') ? 'finished' : 'scheduled';
}

/** El bando sale de qué marcador sube: `scoringTeamId` no es fiable en los goles en propia puerta. */
function goalsOf(m: RawMatch): FootballGoal[] {
  const out: FootballGoal[] = [];
  let prev1 = 0;
  let prev2 = 0;
  const sorted = m.goals
    .filter((g) => g.scoreTeam1 !== null && g.scoreTeam2 !== null)
    .sort((a, b) => a.scoreTeam1! + a.scoreTeam2! - (b.scoreTeam1! + b.scoreTeam2!));
  for (const g of sorted) {
    const side = g.scoreTeam1! > prev1 ? 1 : g.scoreTeam2! > prev2 ? 2 : null;
    prev1 = g.scoreTeam1!;
    prev2 = g.scoreTeam2!;
    const scorer = g.goalGetterName?.trim() || null;
    if (side === null || (g.matchMinute == null && !scorer)) continue;
    out.push({ minute: g.matchMinute ?? null, side, scorer, kind: g.isOwnGoal ? 'own' : g.isPenalty ? 'penalty' : 'regular' });
  }
  return out;
}

function mapOne(raw: RawMatch, league: string, now: Date): OpenLigaMatch {
  const status = statusOf(raw, now);
  const shown = status === 'live' || status === 'finished';
  const final = result(raw, 'AfterExtraTime') ?? result(raw, 'After90Minutes');
  const running = raw.goals.reduce(
    (best, g) => {
      const s1 = g.scoreTeam1 ?? 0;
      const s2 = g.scoreTeam2 ?? 0;
      return s1 + s2 > best.score1 + best.score2 ? { score1: s1, score2: s2 } : best;
    },
    { score1: result(raw, 'HalfTime')?.score1 ?? 0, score2: result(raw, 'HalfTime')?.score2 ?? 0 },
  );
  const score = status === 'finished' && final ? final : running;
  return {
    providerRef: String(raw.matchID),
    competitionCode: league,
    kickoffAt: new Date(raw.matchDateTimeUTC),
    home: team(raw.team1),
    away: team(raw.team2),
    round: raw.group.groupOrderID,
    state: {
      status,
      score1: shown ? (score.score1 ?? 0) : null,
      score2: shown ? (score.score2 ?? 0) : null,
      detail: shown
        ? {
            kind: 'football',
            minute: null, // OpenLigaDB no da el minuto: no se inventa
            injuryTime: null,
            period: null,
            halfTime: result(raw, 'HalfTime'),
            penalties: result(raw, 'AfterPenalties'),
            goals: goalsOf(raw),
          }
        : null,
    },
  };
}

/** Los partidos que no cumplen el contrato se descartan de uno en uno: uno roto no tumba la jornada. */
export function mapOpenLigaMatches(raw: unknown, league: string, now: Date): { matches: OpenLigaMatch[]; discarded: number } {
  if (!Array.isArray(raw)) throw new Error('Contrato OpenLigaDB roto: se esperaba una lista de partidos');
  const matches: OpenLigaMatch[] = [];
  for (const item of raw) {
    const parsed = Match.safeParse(item);
    if (parsed.success) matches.push(mapOne(parsed.data, league, now));
  }
  return { matches, discarded: raw.length - matches.length };
}

export function mapOpenLigaTable(raw: unknown): NormalizedStanding[] {
  return z.array(Row).parse(raw).map((r, i) => ({
    team: team({ teamId: r.teamInfoId, teamName: r.teamName, shortName: r.shortName }),
    position: i + 1,
    played: r.matches,
    won: r.won,
    drawn: r.draw,
    lost: r.lost,
    pointsFor: r.goals,
    pointsAgainst: r.opponentGoals,
    points: r.points,
    form: null,
  }));
}

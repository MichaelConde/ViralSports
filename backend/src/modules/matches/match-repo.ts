import type { Queryable } from '../../db/db.js';
import { dataSourceOf, type DataSource } from '../../provider/attribution.js';
import { isStale, type MatchDetail, type MatchSource, type MatchStatus } from '../../domain/match.js';

export interface TeamRef {
  id: string;
  name: string;
  shortName: string;
  slug: string;
  primaryColor: string;
  logoPath: string | null;
}

/** Lo que recibe la app: el modelo canónico más los datos de presentación. */
export interface MatchView {
  id: string;
  sport: { id: string; name: string };
  competition: { id: string; name: string } | null;
  team1: TeamRef;
  team2: TeamRef;
  homeSide: 1 | 2 | null;
  kickoffAt: Date;
  status: MatchStatus;
  score1: number | null;
  score2: number | null;
  detail: MatchDetail | null;
  source: MatchSource;
  manualOverride: boolean;
  hasProvider: boolean;
  /** Origen del dato automático, para citarlo. null si lo carga un editor. */
  dataSource: DataSource | null;
  updatedAt: Date;
  stale: boolean;
}

export const MATCH_SELECT = `
  SELECT m.id, m.sport_id, s.name AS sport_name, m.competition_id, c.name AS competition_name,
         m.team1_id, t1.name AS t1_name, t1.short_name AS t1_short, t1.slug AS t1_slug, t1.primary_color AS t1_color, t1.logo_path AS t1_logo,
         m.team2_id, t2.name AS t2_name, t2.short_name AS t2_short, t2.slug AS t2_slug, t2.primary_color AS t2_color, t2.logo_path AS t2_logo,
         m.home_side, m.kickoff_at, m.status, m.score1, m.score2, m.detail, m.source, m.stale, m.updated_at,
         m.override_active, (m.provider IS NOT NULL) AS has_provider, m.provider
    FROM matches m
    JOIN sports s ON s.id = m.sport_id
    JOIN teams t1 ON t1.id = m.team1_id
    JOIN teams t2 ON t2.id = m.team2_id
    LEFT JOIN competitions c ON c.id = m.competition_id`;

export interface MatchRow {
  id: string;
  sport_id: string;
  sport_name: string;
  competition_id: string | null;
  competition_name: string | null;
  team1_id: string;
  t1_name: string;
  t1_short: string;
  t1_slug: string;
  t1_color: string;
  t1_logo: string | null;
  team2_id: string;
  t2_name: string;
  t2_short: string;
  t2_slug: string;
  t2_color: string;
  t2_logo: string | null;
  home_side: number | null;
  kickoff_at: Date;
  status: MatchStatus;
  score1: number | null;
  score2: number | null;
  detail: MatchDetail | null;
  source: MatchSource;
  stale: boolean;
  updated_at: Date;
  override_active: boolean;
  has_provider: boolean;
  provider: string | null;
}

export function toMatchView(r: MatchRow, now: Date, staleAfterMs: number): MatchView {
  const updatedAt = new Date(r.updated_at);
  return {
    id: r.id,
    sport: { id: r.sport_id, name: r.sport_name },
    competition: r.competition_id ? { id: r.competition_id, name: r.competition_name ?? '' } : null,
    team1: {
      id: r.team1_id,
      name: r.t1_name,
      shortName: r.t1_short,
      slug: r.t1_slug,
      primaryColor: r.t1_color,
      logoPath: r.t1_logo,
    },
    team2: {
      id: r.team2_id,
      name: r.t2_name,
      shortName: r.t2_short,
      slug: r.t2_slug,
      primaryColor: r.t2_color,
      logoPath: r.t2_logo,
    },
    homeSide: r.home_side === 1 || r.home_side === 2 ? r.home_side : null,
    kickoffAt: new Date(r.kickoff_at),
    status: r.status,
    score1: r.score1,
    score2: r.score2,
    detail: r.detail,
    source: r.source,
    manualOverride: r.override_active,
    hasProvider: r.has_provider,
    dataSource: dataSourceOf(r.provider),
    updatedAt,
    stale: isStale({ status: r.status, source: r.source, stale: r.stale, updatedAt }, now, staleAfterMs),
  };
}

export async function getMatchView(q: Queryable, id: string, now: Date, staleAfterMs: number) {
  const { rows } = await q.query<MatchRow>(`${MATCH_SELECT} WHERE m.id = $1`, [id]);
  return rows[0] ? toMatchView(rows[0], now, staleAfterMs) : null;
}

export interface MatchFilter {
  from?: Date;
  to?: Date;
  sportId?: string;
  teamId?: string;
  statuses?: MatchStatus[];
  order?: 'asc' | 'desc';
  limit?: number;
}

export async function listMatches(q: Queryable, f: MatchFilter, now: Date, staleAfterMs: number) {
  const where: string[] = [];
  const params: unknown[] = [];
  const add = (sql: string, value: unknown) => {
    params.push(value);
    where.push(sql.replace('?', `$${params.length}`));
  };
  if (f.from) add('m.kickoff_at >= ?', f.from);
  if (f.to) add('m.kickoff_at < ?', f.to);
  if (f.sportId) add('m.sport_id = ?', f.sportId);
  if (f.teamId) {
    params.push(f.teamId);
    where.push(`(m.team1_id = $${params.length} OR m.team2_id = $${params.length})`);
  }
  if (f.statuses?.length) add('m.status = ANY(?::text[])', f.statuses);
  params.push(Math.min(f.limit ?? 200, 500));
  const sql = `${MATCH_SELECT}
    ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY m.kickoff_at ${f.order === 'desc' ? 'DESC' : 'ASC'}, m.id
    LIMIT $${params.length}`;
  const { rows } = await q.query<MatchRow>(sql, params);
  return rows.map((r) => toMatchView(r, now, staleAfterMs));
}

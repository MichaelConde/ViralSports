import type { Db, Queryable } from '../db/db.js';
import { sameScoreState, type ProviderMatchState } from '../domain/match.js';
import { normalizeSearch, slugify } from '../lib/text.js';
import { nameVariants } from '../modules/external-news/domain/team-matcher.js';
import type { NormalizedMatch, NormalizedStanding, NormalizedTeam } from '../provider/football-data/mapper.js';
import { notifyMatchUpdated } from '../realtime/match-bus.js';

export const FD = 'football-data';
export const OL = 'openligadb';
export type ProviderId = typeof FD | typeof OL;

/** Equipo del proveedor → equipo interno. Si el administrador lo renombró, se respeta su nombre. */
export async function upsertProviderTeam(q: Queryable, t: NormalizedTeam, sportId: string, cache: Map<string, string>, provider: ProviderId = FD) {
  const cached = cache.get(t.providerRef);
  if (cached) return cached;
  const { rows } = await q.query<{ id: string }>(
    `SELECT team_id AS id FROM team_provider_refs WHERE provider = $1 AND provider_ref = $2
     UNION ALL SELECT id FROM teams WHERE provider = $1 AND provider_ref = $2 LIMIT 1`,
    [provider, t.providerRef],
  );
  let id = rows[0]?.id;
  if (!id) {
    id = await existingTeamByName(q, t, sportId, provider);
    if (id) {
      await q.query('INSERT INTO team_provider_refs (provider, provider_ref, team_id) VALUES ($1, $2, $3)', [provider, t.providerRef, id]);
    }
  }
  if (!id) {
    const base = slugify(t.name) || `equipo-${t.providerRef}`;
    const { rows: clash } = await q.query('SELECT 1 FROM teams WHERE slug = $1', [base]);
    const slug = clash.length ? `${base}-${t.providerRef}` : base;
    const { rows: inserted } = await q.query<{ id: string }>(
      `INSERT INTO teams (sport_id, name, short_name, slug, search_name, provider, provider_ref)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [sportId, t.name, t.shortName, slug, normalizeSearch(`${t.name} ${t.shortName}`), provider, t.providerRef],
    );
    id = inserted[0]!.id;
  }
  cache.set(t.providerRef, id);
  return id;
}

/**
 * El equipo ya existe con el mismo nombre o alias (salvo tildes y siglas), en el catálogo o creado por el otro proveedor:
 * se enlaza en vez de duplicarlo. Manda el catálogo, y solo vale si hay un único candidato.
 */
async function existingTeamByName(q: Queryable, t: NormalizedTeam, sportId: string, provider: ProviderId): Promise<string | undefined> {
  const wanted = new Set(nameVariants(t.name).map(normalizeSearch));
  const { rows } = await q.query<{ id: string; name: string; provider: string | null; aliases: string[] | null }>(
    `SELECT t.id, t.name, t.provider, array_remove(array_agg(a.alias), NULL) AS aliases
       FROM teams t LEFT JOIN team_aliases a ON a.team_id = t.id
      WHERE t.sport_id = $1 AND t.provider IS DISTINCT FROM $2 GROUP BY t.id`,
    [sportId, provider],
  );
  const found = rows.filter((r) => [...nameVariants(r.name), ...(r.aliases ?? [])].some((n) => wanted.has(normalizeSearch(n))));
  const inCatalog = found.filter((r) => r.provider === null);
  const candidates = inCatalog.length ? inCatalog : found;
  return candidates.length === 1 ? candidates[0]!.id : undefined;
}

interface CompetitionRef {
  id: string;
  sport_id: string;
}

export async function activeCompetitions(q: Queryable, provider: ProviderId = FD): Promise<Map<string, CompetitionRef>> {
  const { rows } = await q.query<CompetitionRef & { provider_code: string }>(
    `SELECT id, sport_id, provider_code FROM competitions WHERE provider = $1 AND active`,
    [provider],
  );
  return new Map(rows.map((r) => [r.provider_code, { id: r.id, sport_id: r.sport_id }]));
}

/**
 * Guarda lo que llegó del proveedor. Si hay corrección manual activa, el dato del proveedor
 * se guarda aparte (`provider_state`) pero NO pisa lo que se muestra.
 * Avisa por NOTIFY cuando cambia lo visible o cuando un partido en juego se reconfirma
 * (para que la "antigüedad del dato" en pantalla vuelva a cero).
 */
export async function ingestMatches(db: Db, matches: NormalizedMatch[], now: Date, provider: ProviderId = FD) {
  let inserted = 0;
  let changed = 0;
  await db.tx(async (q) => {
    const comps = await activeCompetitions(q, provider);
    const teamCache = new Map<string, string>();
    for (const m of matches) {
      const comp = comps.get(m.competitionCode);
      if (!comp) continue; // solo competiciones dadas de alta por administración
      const team1 = await upsertProviderTeam(q, m.home, comp.sport_id, teamCache, provider);
      const team2 = await upsertProviderTeam(q, m.away, comp.sport_id, teamCache, provider);
      const { rows } = await q.query<{
        id: string;
        status: ProviderMatchState['status'];
        score1: number | null;
        score2: number | null;
        detail: ProviderMatchState['detail'];
        override_active: boolean;
        stale: boolean;
      }>(
        `SELECT id, status, score1, score2, detail, override_active, stale
           FROM matches WHERE provider = $1 AND provider_ref = $2 FOR UPDATE`,
        [provider, m.providerRef],
      );
      const existing = rows[0];
      const stateJson = JSON.stringify(m.state);
      const detailJson = m.state.detail ? JSON.stringify(m.state.detail) : null;
      if (!existing) {
        const { rows: ins } = await q.query<{ id: string }>(
          `INSERT INTO matches (sport_id, competition_id, team1_id, team2_id, home_side, kickoff_at, status, score1, score2,
                                detail, source, updated_at, provider, provider_ref, provider_state, provider_fetched_at)
           VALUES ($1, $2, $3, $4, 1, $5, $6, $7, $8, $9, 'provider', $10, $11, $12, $13, $10) RETURNING id`,
          [comp.sport_id, comp.id, team1, team2, m.kickoffAt, m.state.status, m.state.score1, m.state.score2, detailJson, now, provider, m.providerRef, stateJson],
        );
        inserted++;
        if (m.state.status === 'live') await notifyMatchUpdated(q, ins[0]!.id);
        continue;
      }
      if (existing.override_active) {
        await q.query(
          `UPDATE matches SET provider_state = $2, provider_fetched_at = $3, kickoff_at = $4 WHERE id = $1`,
          [existing.id, stateJson, now, m.kickoffAt],
        );
        continue;
      }
      const differs = !sameScoreState(existing, m.state);
      await q.query(
        `UPDATE matches
            SET status = $2, score1 = $3, score2 = $4, detail = $5, source = 'provider', stale = false,
                updated_at = $6, provider_state = $7, provider_fetched_at = $6, kickoff_at = $8
          WHERE id = $1`,
        [existing.id, m.state.status, m.state.score1, m.state.score2, detailJson, now, stateJson, m.kickoffAt],
      );
      if (differs) changed++;
      if (differs || existing.stale || m.state.status === 'live') await notifyMatchUpdated(q, existing.id);
    }
  });
  return { inserted, changed };
}

/** Si el proveedor falla, se conserva el último dato y se marca como viejo (RNF-04). */
export async function markLiveMatchesStale(db: Db, provider: ProviderId = FD): Promise<number> {
  return db.tx(async (q) => {
    const { rows } = await q.query<{ id: string }>(
      `UPDATE matches SET stale = true
        WHERE provider = $1 AND status = 'live' AND NOT stale AND NOT override_active
        RETURNING id`,
      [provider],
    );
    for (const r of rows) await notifyMatchUpdated(q, r.id);
    return rows.length;
  });
}

export async function ingestStandings(
  db: Db,
  competitionCode: string,
  season: string,
  rows: NormalizedStanding[],
  now: Date,
  provider: ProviderId = FD,
): Promise<number> {
  return db.tx(async (q) => {
    const comp = (await activeCompetitions(q, provider)).get(competitionCode);
    if (!comp) return 0;
    const cache = new Map<string, string>();
    for (const r of rows) {
      const teamId = await upsertProviderTeam(q, r.team, comp.sport_id, cache, provider);
      await q.query(
        `INSERT INTO team_standings (team_id, competition_id, season, position, played, won, drawn, lost,
                                     points_for, points_against, points, form, source, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'provider', $13)
         ON CONFLICT (team_id, competition_id, season) DO UPDATE SET
           position = EXCLUDED.position, played = EXCLUDED.played, won = EXCLUDED.won, drawn = EXCLUDED.drawn,
           lost = EXCLUDED.lost, points_for = EXCLUDED.points_for, points_against = EXCLUDED.points_against,
           points = EXCLUDED.points, form = EXCLUDED.form, source = 'provider', updated_at = EXCLUDED.updated_at`,
        [teamId, comp.id, season, r.position, r.played, r.won, r.drawn, r.lost, r.pointsFor, r.pointsAgainst, r.points, r.form, now],
      );
    }
    return rows.length;
  });
}

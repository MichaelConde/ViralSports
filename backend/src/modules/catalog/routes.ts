import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { audit, requireActor } from '../../deps.js';
import { policy } from '../../domain/permissions.js';
import { forbiddenTeam, notFound } from '../../lib/errors.js';
import { normalizeSearch } from '../../lib/text.js';
import { IdParams, parse, plainText } from '../../lib/validation.js';
import { latestExternalNews } from '../external-news/index.js';
import { listMatches } from '../matches/match-repo.js';
import { listNews } from '../news/news-repo.js';

const TeamsQuery = z.object({
  sport: z.string().max(40).optional(),
  q: z.string().trim().max(60).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(5000).default(0),
});

const TeamKeyParams = z.object({ key: z.string().min(1).max(80) });

const PlayerBody = z.object({
  name: plainText(2, 80),
  position: plainText(1, 30).nullable().optional(),
  shirtNumber: z.number().int().min(0).max(999).nullable().optional(),
  nationality: plainText(2, 40).nullable().optional(),
  birthDate: z.iso.date().nullable().optional(),
});

const StandingBody = z.object({
  season: z.string().trim().min(4).max(20),
  position: z.number().int().min(1).max(500).nullable(),
  played: z.number().int().min(0),
  won: z.number().int().min(0),
  drawn: z.number().int().min(0).default(0),
  lost: z.number().int().min(0),
  pointsFor: z.number().int().min(0).default(0),
  pointsAgainst: z.number().int().min(0).default(0),
  points: z.number().int().nullable().default(null),
});

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface TeamRow {
  id: string;
  sport_id: string;
  sport_name: string;
  name: string;
  short_name: string;
  slug: string;
  city: string | null;
  country: string | null;
  primary_color: string;
  logo_path: string | null;
  has_live_source: boolean;
}

const TEAM_SELECT = `
  SELECT t.id, t.sport_id, s.name AS sport_name, t.name, t.short_name, t.slug, t.city, t.country,
         t.primary_color, t.logo_path, (t.provider IS NOT NULL OR EXISTS (SELECT 1 FROM team_provider_refs r WHERE r.team_id = t.id)) AS has_live_source
    FROM teams t JOIN sports s ON s.id = t.sport_id`;

export function toTeam(r: TeamRow) {
  return {
    id: r.id,
    sport: { id: r.sport_id, name: r.sport_name },
    name: r.name,
    shortName: r.short_name,
    slug: r.slug,
    city: r.city,
    country: r.country,
    primaryColor: r.primary_color,
    logoPath: r.logo_path,
    hasLiveSource: r.has_live_source,
  };
}

export async function catalogRoutes(app: FastifyInstance) {
  const { db, clock, config } = app.deps;
  const staleMs = config.LIVE_STALE_AFTER_SECONDS * 1000;

  app.get('/sports', async (_req, reply) => {
    reply.header('Cache-Control', 'public, max-age=300');
    const { rows } = await db.query<{ id: string; name: string; live_source: string | null; team_count: number }>(
      `SELECT s.id, s.name, s.live_source, (SELECT count(*)::int FROM teams t WHERE t.sport_id = s.id) AS team_count
         FROM sports s ORDER BY s.sort_order, s.name`,
    );
    return { items: rows.map((r) => ({ id: r.id, name: r.name, liveSource: r.live_source, teamCount: r.team_count })) };
  });

  app.get('/competitions', async (req, reply) => {
    const q = parse(z.object({ sport: z.string().max(40).optional() }), req.query);
    reply.header('Cache-Control', 'public, max-age=300');
    const { rows } = await db.query<{ id: string; sport_id: string; name: string; slug: string; provider: string | null }>(
      `SELECT id, sport_id, name, slug, provider FROM competitions
        WHERE active AND ($1::text IS NULL OR sport_id = $1) ORDER BY name`,
      [q.sport ?? null],
    );
    return {
      items: rows.map((r) => ({ id: r.id, sportId: r.sport_id, name: r.name, slug: r.slug, automatic: !!r.provider })),
    };
  });

  // RF-02. Listado y búsqueda sin depender de tildes ("atletico" encuentra "Atlético").
  app.get('/teams', async (req, reply) => {
    const q = parse(TeamsQuery, req.query);
    reply.header('Cache-Control', 'public, max-age=60');
    const search = q.q ? `%${normalizeSearch(q.q).replace(/[%_\\]/g, '\\$&')}%` : null;
    // Primero los equipos dados de alta en el catálogo; después los que creó un proveedor al leer su calendario.
    const { rows } = await db.query<TeamRow>(
      `${TEAM_SELECT}
        WHERE ($1::text IS NULL OR t.sport_id = $1)
          AND ($2::text IS NULL OR t.search_name LIKE $2)
        ORDER BY (t.provider IS NOT NULL), t.name, t.id LIMIT $3 OFFSET $4`,
      [q.sport ?? null, search, q.limit + 1, q.offset],
    );
    const hasMore = rows.length > q.limit;
    return { items: rows.slice(0, q.limit).map(toTeam), nextOffset: hasMore ? q.offset + q.limit : null };
  });

  /**
   * RF-03. Ficha de equipo en UNA petición: noticias, medios externos, en juego, próximos,
   * último resultado, clasificación, plantilla y foro. Es la pantalla más visitada (RNF-01).
   */
  app.get('/teams/:key', async (req, reply) => {
    const { key } = parse(TeamKeyParams, req.params);
    const isId = UUID_RE.test(key);
    const { rows } = await db.query<TeamRow>(`${TEAM_SELECT} WHERE ${isId ? 't.id = $1' : 't.slug = $1'}`, [key]);
    const row = rows[0];
    if (!row) throw notFound('Equipo');
    const team = toTeam(row);
    const now = clock.now();

    const [news, external, live, upcoming, lastResult, standings, roster, forum] = await Promise.all([
      listNews(db, { teamIds: [team.id], limit: 5 }),
      latestExternalNews(db, { teamIds: [team.id], limit: 5, commercialMode: config.APP_COMMERCIAL_MODE }),
      listMatches(db, { teamId: team.id, statuses: ['live'], limit: 3 }, now, staleMs),
      listMatches(
        db,
        { teamId: team.id, statuses: ['scheduled', 'postponed'], from: new Date(now.getTime() - 3 * 3_600_000), limit: 5 },
        now,
        staleMs,
      ),
      listMatches(db, { teamId: team.id, statuses: ['finished'], order: 'desc', limit: 1 }, now, staleMs),
      db.query<{
        competition_id: string;
        competition_name: string;
        season: string;
        position: number | null;
        played: number;
        won: number;
        drawn: number;
        lost: number;
        points_for: number;
        points_against: number;
        points: number | null;
        form: string | null;
        source: string;
        updated_at: Date;
      }>(
        `SELECT ts.*, c.name AS competition_name FROM team_standings ts
           JOIN competitions c ON c.id = ts.competition_id
          WHERE ts.team_id = $1 ORDER BY ts.season DESC, c.name`,
        [team.id],
      ),
      db.query<{ n: number }>('SELECT count(*)::int AS n FROM players WHERE team_id = $1 AND active', [team.id]),
      db.query<{ threads: number; last_post_at: Date | null }>(
        `SELECT count(*)::int AS threads, max(last_post_at) AS last_post_at
           FROM forum_threads WHERE team_id = $1 AND NOT hidden`,
        [team.id],
      ),
    ]);

    reply.header('Cache-Control', 'public, max-age=15');
    return {
      team,
      news: news.items,
      external,
      liveMatches: live,
      upcomingMatches: upcoming,
      lastResult: lastResult[0] ?? null,
      standings: standings.rows.map((s) => ({
        competition: { id: s.competition_id, name: s.competition_name },
        season: s.season,
        position: s.position,
        played: s.played,
        won: s.won,
        drawn: s.drawn,
        lost: s.lost,
        pointsFor: s.points_for,
        pointsAgainst: s.points_against,
        points: s.points,
        form: s.form,
        source: s.source,
        updatedAt: s.updated_at,
      })),
      rosterSize: roster.rows[0]?.n ?? 0,
      forum: { threadCount: forum.rows[0]?.threads ?? 0, lastPostAt: forum.rows[0]?.last_post_at ?? null },
    };
  });

  app.get('/teams/:id/roster', async (req, reply) => {
    const { id } = parse(IdParams, req.params);
    reply.header('Cache-Control', 'public, max-age=300');
    const { rows } = await db.query<{
      id: string;
      name: string;
      position: string | null;
      shirt_number: number | null;
      nationality: string | null;
      birth_date: string | Date | null;
    }>(
      `SELECT id, name, position, shirt_number, nationality, birth_date
         FROM players WHERE team_id = $1 AND active ORDER BY shirt_number NULLS LAST, name`,
      [id],
    );
    return {
      items: rows.map((p) => ({
        id: p.id,
        name: p.name,
        position: p.position,
        shirtNumber: p.shirt_number,
        nationality: p.nationality,
        birthDate: p.birth_date instanceof Date ? p.birth_date.toISOString().slice(0, 10) : p.birth_date,
      })),
    };
  });

  // Plantilla: la mantiene el editor del equipo.
  app.post('/teams/:id/roster', async (req, reply) => {
    const actor = requireActor(req);
    const { id: teamId } = parse(IdParams, req.params);
    if (!policy.editRoster(actor, teamId)) throw forbiddenTeam();
    const body = parse(PlayerBody, req.body);
    const playerId = await db.tx(async (q) => {
      const { rows } = await q.query<{ id: string }>(
        `INSERT INTO players (team_id, name, position, shirt_number, nationality, birth_date, updated_by, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
        [teamId, body.name, body.position ?? null, body.shirtNumber ?? null, body.nationality ?? null, body.birthDate ?? null, actor.id, clock.now()],
      );
      await audit(q, { actorId: actor.id, action: 'roster.added', targetType: 'player', targetId: rows[0]!.id, teamId });
      return rows[0]!.id;
    });
    reply.code(201);
    return { id: playerId };
  });

  app.patch('/roster/:id', async (req) => {
    const actor = requireActor(req);
    const { id } = parse(IdParams, req.params);
    const body = parse(PlayerBody.partial(), req.body);
    return db.tx(async (q) => {
      const { rows } = await q.query<{ team_id: string }>('SELECT team_id FROM players WHERE id = $1 FOR UPDATE', [id]);
      const p = rows[0];
      if (!p) throw notFound('Jugador');
      if (!policy.editRoster(actor, p.team_id)) throw forbiddenTeam();
      await q.query(
        `UPDATE players SET
           name = COALESCE($2, name),
           position = CASE WHEN $3::boolean THEN $4 ELSE position END,
           shirt_number = CASE WHEN $5::boolean THEN $6::int ELSE shirt_number END,
           nationality = CASE WHEN $7::boolean THEN $8 ELSE nationality END,
           birth_date = CASE WHEN $9::boolean THEN $10::date ELSE birth_date END,
           updated_by = $11, updated_at = $12
         WHERE id = $1`,
        [
          id,
          body.name ?? null,
          body.position !== undefined,
          body.position ?? null,
          body.shirtNumber !== undefined,
          body.shirtNumber ?? null,
          body.nationality !== undefined,
          body.nationality ?? null,
          body.birthDate !== undefined,
          body.birthDate ?? null,
          actor.id,
          clock.now(),
        ],
      );
      await audit(q, { actorId: actor.id, action: 'roster.updated', targetType: 'player', targetId: id, teamId: p.team_id });
      return { id };
    });
  });

  app.delete('/roster/:id', async (req, reply) => {
    const actor = requireActor(req);
    const { id } = parse(IdParams, req.params);
    await db.tx(async (q) => {
      const { rows } = await q.query<{ team_id: string }>('SELECT team_id FROM players WHERE id = $1 FOR UPDATE', [id]);
      const p = rows[0];
      if (!p) throw notFound('Jugador');
      if (!policy.editRoster(actor, p.team_id)) throw forbiddenTeam();
      await q.query('UPDATE players SET active = false, updated_by = $2, updated_at = $3 WHERE id = $1', [id, actor.id, clock.now()]);
      await audit(q, { actorId: actor.id, action: 'roster.removed', targetType: 'player', targetId: id, teamId: p.team_id });
    });
    reply.code(204);
  });

  // Estadísticas de deportes editoriales (en fútbol con fuente las escribe el worker).
  app.put('/teams/:id/standings/:competitionId', async (req) => {
    const actor = requireActor(req);
    const { id: teamId, competitionId } = parse(z.object({ id: z.uuid(), competitionId: z.uuid() }), req.params);
    if (!policy.editStandings(actor, teamId)) throw forbiddenTeam();
    const b = parse(StandingBody, req.body);
    await db.tx(async (q) => {
      await q.query(
        `INSERT INTO team_standings (team_id, competition_id, season, position, played, won, drawn, lost,
                                     points_for, points_against, points, source, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'editor', $12)
         ON CONFLICT (team_id, competition_id, season) DO UPDATE SET
           position = EXCLUDED.position, played = EXCLUDED.played, won = EXCLUDED.won, drawn = EXCLUDED.drawn,
           lost = EXCLUDED.lost, points_for = EXCLUDED.points_for, points_against = EXCLUDED.points_against,
           points = EXCLUDED.points, source = 'editor', updated_at = EXCLUDED.updated_at`,
        [teamId, competitionId, b.season, b.position, b.played, b.won, b.drawn, b.lost, b.pointsFor, b.pointsAgainst, b.points, clock.now()],
      );
      await audit(q, { actorId: actor.id, action: 'standings.updated', targetType: 'team', targetId: teamId, teamId });
    });
    return { ok: true };
  });
}

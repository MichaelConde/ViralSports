import type { FastifyInstance } from 'fastify';
import type { ServerResponse } from 'node:http';
import { z } from 'zod';
import { audit, requireActor } from '../../deps.js';
import { MATCH_STATUSES, type ManualDetail, type ProviderMatchState } from '../../domain/match.js';
import { policy } from '../../domain/permissions.js';
import { AppError, forbiddenTeam, notFound } from '../../lib/errors.js';
import { IdParams, parse } from '../../lib/validation.js';
import { notifyMatchUpdated } from '../../realtime/match-bus.js';
import { getMatchView, listMatches } from './match-repo.js';

const MAX_RANGE_MS = 8 * 86_400_000;
const MAX_STREAMS = 2_000;
const HEARTBEAT_MS = 15_000;

const ListQuery = z
  .object({
    from: z.iso.datetime({ offset: true }),
    to: z.iso.datetime({ offset: true }),
    sport: z.string().max(40).optional(),
    team: z.uuid().optional(),
  })
  .refine((q) => Date.parse(q.to) > Date.parse(q.from) && Date.parse(q.to) - Date.parse(q.from) <= MAX_RANGE_MS, {
    message: 'Rango de fechas no válido (máximo 8 días)',
  });

const TeamMatchesQuery = z.object({
  scope: z.enum(['upcoming', 'past']).default('upcoming'),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

const ScoreBody = z.object({
  status: z.enum(MATCH_STATUSES),
  score1: z.number().int().min(0).max(999).nullable(),
  score2: z.number().int().min(0).max(999).nullable(),
  minute: z.number().int().min(0).max(200).nullable().optional(),
  period: z.string().trim().max(20).nullable().optional(),
});

const CreateMatchBody = z.object({
  team1Id: z.uuid(),
  team2Id: z.uuid(),
  homeSide: z.union([z.literal(1), z.literal(2)]).nullable().default(1),
  kickoffAt: z.iso.datetime({ offset: true }),
  competitionId: z.uuid().nullable().optional(),
});

export async function matchRoutes(app: FastifyInstance) {
  const { db, clock, config, bus } = app.deps;
  const staleMs = config.LIVE_STALE_AFTER_SECONDS * 1000;
  const openResponses = new Set<ServerResponse>();

  app.addHook('onClose', async () => {
    for (const res of openResponses) res.end();
    openResponses.clear();
  });

  // RF-07. Tablero: la app manda el día local como rango UTC, así el servidor no adivina zonas horarias.
  app.get('/matches', async (req, reply) => {
    const q = parse(ListQuery, req.query);
    reply.header('Cache-Control', 'public, max-age=15');
    return {
      items: await listMatches(
        db,
        { from: new Date(q.from), to: new Date(q.to), sportId: q.sport, teamId: q.team },
        clock.now(),
        staleMs,
      ),
    };
  });

  app.get('/teams/:id/matches', async (req, reply) => {
    const { id } = parse(IdParams, req.params);
    const q = parse(TeamMatchesQuery, req.query);
    const now = clock.now();
    reply.header('Cache-Control', 'public, max-age=30');
    const items =
      q.scope === 'upcoming'
        ? await listMatches(
            db,
            { teamId: id, from: new Date(now.getTime() - 4 * 3_600_000), statuses: ['scheduled', 'live', 'postponed'], limit: q.limit },
            now,
            staleMs,
          )
        : await listMatches(db, { teamId: id, statuses: ['finished'], order: 'desc', limit: q.limit }, now, staleMs);
    return { items };
  });

  // RF-08 / RF-10. Siempre devuelve el último dato guardado; `stale` avisa si es viejo.
  app.get('/matches/:id', async (req, reply) => {
    const { id } = parse(IdParams, req.params);
    const view = await getMatchView(db, id, clock.now(), staleMs);
    if (!view) throw notFound('Partido');
    reply.header('Cache-Control', 'no-cache');
    return view;
  });

  /**
   * RF-09 / RNF-07. Canal SSE de un partido. Primero manda el snapshot (también al reconectar),
   * después un evento `score` por cada cambio. La app solo lo abre en la pantalla de partido.
   */
  app.get('/matches/:id/stream', async (req, reply) => {
    const { id } = parse(IdParams, req.params);
    const initial = await getMatchView(db, id, clock.now(), staleMs);
    if (!initial) throw notFound('Partido');
    if (bus.openStreams() >= MAX_STREAMS) {
      throw new AppError(503, 'TOO_MANY_STREAMS', 'Demasiadas conexiones en directo, reintenta en unos segundos');
    }

    reply.hijack();
    const res = reply.raw;
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    openResponses.add(res);
    const send = (event: string, data: unknown) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };
    res.write('retry: 3000\n\n');
    send('snapshot', initial);

    const unsubscribe = bus.subscribe(id, (view) => send('score', view));
    const heartbeat = setInterval(() => res.write(': ping\n\n'), HEARTBEAT_MS);
    const cleanup = () => {
      clearInterval(heartbeat);
      unsubscribe();
      openResponses.delete(res);
    };
    req.raw.on('close', cleanup);
    res.on('close', cleanup);
  });

  // Partido manual (deportes sin fuente): lo crea un editor de uno de los dos equipos.
  app.post('/matches', async (req, reply) => {
    const actor = requireActor(req);
    const body = parse(CreateMatchBody, req.body);
    if (body.team1Id === body.team2Id) throw new AppError(400, 'VALIDATION_FAILED', 'Los equipos deben ser distintos');
    if (!policy.editScore(actor, { team1Id: body.team1Id, team2Id: body.team2Id })) throw forbiddenTeam();
    const { rows: teams } = await db.query<{ id: string; sport_id: string }>(
      'SELECT id, sport_id FROM teams WHERE id = ANY($1::uuid[])',
      [[body.team1Id, body.team2Id]],
    );
    if (teams.length !== 2) throw notFound('Equipo');
    const sportId = teams[0]!.sport_id;
    if (teams.some((t) => t.sport_id !== sportId)) {
      throw new AppError(400, 'VALIDATION_FAILED', 'Los dos equipos deben ser del mismo deporte');
    }
    if (body.competitionId) {
      const { rows } = await db.query('SELECT 1 FROM competitions WHERE id = $1 AND sport_id = $2', [
        body.competitionId,
        sportId,
      ]);
      if (!rows.length) throw new AppError(400, 'VALIDATION_FAILED', 'Competición no válida para ese deporte');
    }
    const now = clock.now();
    const matchId = await db.tx(async (q) => {
      const { rows } = await q.query<{ id: string }>(
        `INSERT INTO matches (sport_id, competition_id, team1_id, team2_id, home_side, kickoff_at, status, source, created_by, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, 'scheduled', 'editor', $7, $8, $8) RETURNING id`,
        [sportId, body.competitionId ?? null, body.team1Id, body.team2Id, body.homeSide, new Date(body.kickoffAt), actor.id, now],
      );
      const id = rows[0]!.id;
      await audit(q, { actorId: actor.id, action: 'match.created', targetType: 'match', targetId: id, teamId: body.team1Id });
      return id;
    });
    reply.code(201);
    return getMatchView(db, matchId, now, staleMs);
  });

  /**
   * RF-11. Cargar o corregir el marcador. En partidos con proveedor activa la corrección
   * manual, que gana al dato automático hasta que el editor la suelta.
   */
  app.put('/matches/:id/score', async (req) => {
    const actor = requireActor(req);
    const { id } = parse(IdParams, req.params);
    const body = parse(ScoreBody, req.body);
    const now = clock.now();
    await db.tx(async (q) => {
      const { rows } = await q.query<{ team1_id: string; team2_id: string; provider: string | null }>(
        'SELECT team1_id, team2_id, provider FROM matches WHERE id = $1 FOR UPDATE',
        [id],
      );
      const m = rows[0];
      if (!m) throw notFound('Partido');
      if (!policy.editScore(actor, { team1Id: m.team1_id, team2Id: m.team2_id })) throw forbiddenTeam();
      const detail: ManualDetail | null =
        body.minute != null || body.period
          ? { kind: 'manual', minute: body.minute ?? null, period: body.period ?? null }
          : null;
      await q.query(
        `UPDATE matches
            SET status = $2, score1 = $3, score2 = $4, detail = $5, source = 'editor', stale = false, updated_at = $6,
                override_active = (provider IS NOT NULL), override_by = $7, override_at = $6
          WHERE id = $1`,
        [id, body.status, body.score1, body.score2, detail ? JSON.stringify(detail) : null, now, actor.id],
      );
      await audit(q, {
        actorId: actor.id,
        action: m.provider ? 'match.override' : 'match.score',
        targetType: 'match',
        targetId: id,
        teamId: actor.editorTeamIds.has(m.team1_id) ? m.team1_id : m.team2_id,
        meta: { status: body.status, score1: body.score1, score2: body.score2 },
      });
      await notifyMatchUpdated(q, id);
    });
    return getMatchView(db, id, now, staleMs);
  });

  // Soltar la corrección: vuelve el último dato del proveedor.
  app.delete('/matches/:id/override', async (req) => {
    const actor = requireActor(req);
    const { id } = parse(IdParams, req.params);
    const now = clock.now();
    await db.tx(async (q) => {
      const { rows } = await q.query<{
        team1_id: string;
        team2_id: string;
        provider: string | null;
        override_active: boolean;
        provider_state: ProviderMatchState | null;
        provider_fetched_at: Date | null;
      }>(
        `SELECT team1_id, team2_id, provider, override_active, provider_state, provider_fetched_at
           FROM matches WHERE id = $1 FOR UPDATE`,
        [id],
      );
      const m = rows[0];
      if (!m) throw notFound('Partido');
      if (!policy.editScore(actor, { team1Id: m.team1_id, team2Id: m.team2_id })) throw forbiddenTeam();
      if (!m.provider || !m.override_active) {
        throw new AppError(409, 'CONFLICT', 'Este partido no tiene una corrección manual activa');
      }
      const ps = m.provider_state;
      await q.query(
        `UPDATE matches
            SET override_active = false, override_by = NULL, override_at = NULL, source = 'provider',
                status = COALESCE($2, status), score1 = $3, score2 = $4, detail = $5, updated_at = $6, stale = false
          WHERE id = $1`,
        [
          id,
          ps?.status ?? null,
          ps?.score1 ?? null,
          ps?.score2 ?? null,
          ps?.detail ? JSON.stringify(ps.detail) : null,
          m.provider_fetched_at ?? now,
        ],
      );
      await audit(q, { actorId: actor.id, action: 'match.override_released', targetType: 'match', targetId: id });
      await notifyMatchUpdated(q, id);
    });
    return getMatchView(db, id, now, staleMs);
  });
}

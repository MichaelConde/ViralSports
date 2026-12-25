import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { audit, requireActor } from '../../deps.js';
import { policy, type Actor } from '../../domain/permissions.js';
import { AppError, forbidden, notFound } from '../../lib/errors.js';
import { normalizeSearch, slugify } from '../../lib/text.js';
import { HexColor, HttpUrl, IdParams, MediaPath, parse, plainText } from '../../lib/validation.js';

function requireAdmin(req: FastifyRequest): Actor {
  const actor = requireActor(req);
  if (!policy.administer(actor)) throw forbidden('Solo administración');
  return actor;
}

const SportBody = z.object({
  id: z.string().regex(/^[a-z][a-z0-9-]{1,30}$/),
  name: plainText(2, 40),
  sortOrder: z.number().int().min(0).max(1000).default(100),
});

const CompetitionBody = z
  .object({
    sportId: z.string().max(40),
    name: plainText(2, 80),
    provider: z.enum(['football-data', 'openligadb']).nullable().default(null),
    providerCode: z.string().regex(/^[A-Z0-9]{2,6}$/).nullable().default(null),
    active: z.boolean().default(true),
  })
  .refine((c) => !!c.provider === !!c.providerCode, { message: 'Proveedor y código van juntos' });

const TeamBody = z.object({
  sportId: z.string().max(40),
  name: plainText(2, 80),
  shortName: plainText(2, 30),
  city: plainText(2, 60).nullable().optional(),
  country: plainText(2, 60).nullable().optional(),
  primaryColor: HexColor.optional(),
  logoPath: MediaPath.nullable().optional(),
});

const EditorParams = z.object({ teamId: z.uuid(), userId: z.uuid() });

async function uniqueSlug(db: FastifyInstance['deps']['db'], table: 'teams' | 'competitions', base: string) {
  const root = slugify(base) || 'item';
  for (let i = 0; i < 50; i++) {
    const candidate = i === 0 ? root : `${root}-${i + 1}`;
    const { rows } = await db.query(`SELECT 1 FROM ${table} WHERE slug = $1`, [candidate]);
    if (!rows.length) return candidate;
  }
  throw new AppError(409, 'CONFLICT', 'No se pudo generar un identificador único');
}

export async function adminRoutes(app: FastifyInstance) {
  const { db, clock } = app.deps;

  app.post('/admin/sports', async (req, reply) => {
    const actor = requireAdmin(req);
    const b = parse(SportBody, req.body);
    await db.query('INSERT INTO sports (id, name, sort_order) VALUES ($1, $2, $3)', [b.id, b.name, b.sortOrder]);
    await audit(db, { actorId: actor.id, action: 'sport.created', targetType: 'sport', targetId: b.id });
    reply.code(201);
    return { id: b.id };
  });

  app.post('/admin/competitions', async (req, reply) => {
    const actor = requireAdmin(req);
    const b = parse(CompetitionBody, req.body);
    const slug = await uniqueSlug(db, 'competitions', b.name);
    const { rows } = await db.query<{ id: string }>(
      `INSERT INTO competitions (sport_id, name, slug, provider, provider_code, active)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [b.sportId, b.name, slug, b.provider, b.providerCode, b.active],
    );
    await audit(db, { actorId: actor.id, action: 'competition.created', targetType: 'competition', targetId: rows[0]!.id });
    reply.code(201);
    return { id: rows[0]!.id, slug };
  });

  app.patch('/admin/competitions/:id', async (req) => {
    const actor = requireAdmin(req);
    const { id } = parse(IdParams, req.params);
    const b = parse(z.object({ name: plainText(2, 80).optional(), active: z.boolean().optional() }), req.body);
    const { rowCount } = await db.query(
      'UPDATE competitions SET name = COALESCE($2, name), active = COALESCE($3, active) WHERE id = $1',
      [id, b.name ?? null, b.active ?? null],
    );
    if (!rowCount) throw notFound('Competición');
    await audit(db, { actorId: actor.id, action: 'competition.updated', targetType: 'competition', targetId: id });
    return { ok: true };
  });

  app.post('/admin/teams', async (req, reply) => {
    const actor = requireAdmin(req);
    const b = parse(TeamBody, req.body);
    const slug = await uniqueSlug(db, 'teams', b.name);
    const { rows } = await db.query<{ id: string }>(
      `INSERT INTO teams (sport_id, name, short_name, slug, search_name, city, country, primary_color, logo_path)
       VALUES ($1, $2, $3, $4, $5, $6, $7, COALESCE($8, '#0C1F3A'), $9) RETURNING id`,
      [
        b.sportId,
        b.name,
        b.shortName,
        slug,
        normalizeSearch(`${b.name} ${b.shortName} ${b.city ?? ''}`),
        b.city ?? null,
        b.country ?? null,
        b.primaryColor ?? null,
        b.logoPath ?? null,
      ],
    );
    await audit(db, { actorId: actor.id, action: 'team.created', targetType: 'team', targetId: rows[0]!.id, teamId: rows[0]!.id });
    reply.code(201);
    return { id: rows[0]!.id, slug };
  });

  app.patch('/admin/teams/:id', async (req) => {
    const actor = requireAdmin(req);
    const { id } = parse(IdParams, req.params);
    const b = parse(TeamBody.omit({ sportId: true }).partial(), req.body);
    const { rows } = await db.query<{ name: string; short_name: string; city: string | null }>(
      'SELECT name, short_name, city FROM teams WHERE id = $1',
      [id],
    );
    const cur = rows[0];
    if (!cur) throw notFound('Equipo');
    const name = b.name ?? cur.name;
    const shortName = b.shortName ?? cur.short_name;
    const city = b.city !== undefined ? b.city : cur.city;
    await db.query(
      `UPDATE teams SET name = $2, short_name = $3, city = $4, country = COALESCE($5, country),
              primary_color = COALESCE($6, primary_color), logo_path = CASE WHEN $7::boolean THEN $8 ELSE logo_path END,
              search_name = $9, updated_at = $10
        WHERE id = $1`,
      [
        id,
        name,
        shortName,
        city,
        b.country ?? null,
        b.primaryColor ?? null,
        b.logoPath !== undefined,
        b.logoPath ?? null,
        normalizeSearch(`${name} ${shortName} ${city ?? ''}`),
        clock.now(),
      ],
    );
    await audit(db, { actorId: actor.id, action: 'team.updated', targetType: 'team', targetId: id, teamId: id });
    return { ok: true };
  });

  app.get('/admin/users', async (req) => {
    requireAdmin(req);
    const q = parse(z.object({ q: z.string().trim().min(2).max(80) }), req.query);
    const { rows } = await db.query<{ id: string; email: string; display_name: string; role: string }>(
      `SELECT id, email, display_name, role FROM users
        WHERE deleted_at IS NULL AND (lower(email) LIKE $1 OR lower(display_name) LIKE $1)
        ORDER BY display_name LIMIT 20`,
      [`%${q.q.toLowerCase().replace(/[%_\\]/g, '\\$&')}%`],
    );
    return { items: rows.map((u) => ({ id: u.id, email: u.email, displayName: u.display_name, role: u.role })) };
  });

  // Nombrar y retirar editores de equipo.
  app.put('/admin/teams/:teamId/editors/:userId', async (req) => {
    const actor = requireAdmin(req);
    const { teamId, userId } = parse(EditorParams, req.params);
    const { rows } = await db.query<{ role: string }>('SELECT role FROM users WHERE id = $1 AND deleted_at IS NULL', [userId]);
    if (!rows[0]) throw notFound('Usuario');
    // El administrador es una cuenta aparte: no se le da rol de editor.
    if (rows[0].role === 'admin') throw new AppError(400, 'VALIDATION_FAILED', 'Una cuenta de administración no puede ser editora');
    await db.query(
      `INSERT INTO team_editors (team_id, user_id, granted_by, granted_at) VALUES ($1, $2, $3, $4)
       ON CONFLICT (team_id, user_id) DO NOTHING`,
      [teamId, userId, actor.id, clock.now()],
    );
    await audit(db, { actorId: actor.id, action: 'editor.granted', targetType: 'user', targetId: userId, teamId });
    return { ok: true };
  });

  app.delete('/admin/teams/:teamId/editors/:userId', async (req, reply) => {
    const actor = requireAdmin(req);
    const { teamId, userId } = parse(EditorParams, req.params);
    await db.query('DELETE FROM team_editors WHERE team_id = $1 AND user_id = $2', [teamId, userId]);
    await audit(db, { actorId: actor.id, action: 'editor.revoked', targetType: 'user', targetId: userId, teamId });
    reply.code(204);
  });

  // Medios externos: ver src/modules/external-news (ADR-002).

  // ── Operación ──
  app.get('/admin/provider-usage', async (req) => {
    requireAdmin(req);
    const now = clock.now();
    const { rows } = await db.query<{ last_minute: number; last_hour: number; last_day: number; errors_day: number }>(
      `SELECT count(*) FILTER (WHERE called_at > $1::timestamptz - interval '1 minute')::int AS last_minute,
              count(*) FILTER (WHERE called_at > $1::timestamptz - interval '1 hour')::int AS last_hour,
              count(*)::int AS last_day,
              count(*) FILTER (WHERE ok = false)::int AS errors_day
         FROM provider_calls WHERE provider = 'football-data' AND called_at > $1::timestamptz - interval '1 day'`,
      [now],
    );
    const { rows: jobs } = await db.query('SELECT name, last_run_at, last_success_at, last_error FROM worker_jobs ORDER BY name');
    return { calls: rows[0], jobs };
  });

  app.get('/admin/client-errors', async (req) => {
    requireAdmin(req);
    const { rows } = await db.query(
      'SELECT id, platform, app_version AS "appVersion", message, stack, created_at AS "createdAt" FROM client_errors ORDER BY id DESC LIMIT 100',
    );
    return { items: rows };
  });
}

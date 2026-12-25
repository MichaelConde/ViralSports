import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { audit, requireActor } from '../../deps.js';
import { isAdmin, policy } from '../../domain/permissions.js';
import { forbidden, forbiddenTeam, notFound } from '../../lib/errors.js';
import { IdParams, parse } from '../../lib/validation.js';
import { hidePost } from '../forum/routes.js';

const QueueQuery = z.object({
  status: z.enum(['open', 'resolved']).default('open'),
  team: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
const ResolveBody = z.object({ action: z.enum(['hide', 'dismiss']) });

/** RF-16. Cola de reportes: el editor ve la de sus equipos; el administrador, la global. */
export async function moderationRoutes(app: FastifyInstance) {
  const { db, clock } = app.deps;

  app.get('/moderation/reports', async (req, reply) => {
    const actor = requireActor(req);
    const q = parse(QueueQuery, req.query);
    const admin = isAdmin(actor);
    if (!admin && actor.editorTeamIds.size === 0) throw forbidden('La cola de reportes es para editores y administración');
    if (q.team && !policy.resolveReport(actor, q.team)) throw forbiddenTeam();
    const teamScope = q.team ? [q.team] : admin ? null : [...actor.editorTeamIds];
    const { rows } = await db.query<{
      id: string;
      reason: string;
      note: string | null;
      created_at: Date;
      resolved_at: Date | null;
      resolution: string | null;
      post_id: string;
      post_body: string | null;
      post_hidden: boolean;
      post_created_at: Date;
      post_author: string | null;
      thread_id: string;
      thread_title: string;
      team_id: string;
      team_name: string;
      reporter_name: string | null;
    }>(
      `SELECT r.id, r.reason, r.note, r.created_at, r.resolved_at, r.resolution,
              p.id AS post_id, p.body AS post_body, p.hidden AS post_hidden, p.created_at AS post_created_at,
              CASE WHEN au.deleted_at IS NULL THEN au.display_name END AS post_author,
              th.id AS thread_id, th.title AS thread_title, t.id AS team_id, t.name AS team_name,
              CASE WHEN ru.deleted_at IS NULL THEN ru.display_name END AS reporter_name
         FROM forum_reports r
         JOIN forum_posts p ON p.id = r.post_id
         JOIN forum_threads th ON th.id = p.thread_id
         JOIN teams t ON t.id = r.team_id
         LEFT JOIN users au ON au.id = p.author_id
         LEFT JOIN users ru ON ru.id = r.reporter_id
        WHERE ($1::uuid[] IS NULL OR r.team_id = ANY($1::uuid[]))
          AND (CASE WHEN $2 = 'open' THEN r.resolved_at IS NULL ELSE r.resolved_at IS NOT NULL END)
        ORDER BY r.created_at ${q.status === 'open' ? 'ASC' : 'DESC'}
        LIMIT $3`,
      [teamScope, q.status, q.limit],
    );
    reply.header('Cache-Control', 'private, no-store');
    return {
      items: rows.map((r) => ({
        id: r.id,
        reason: r.reason,
        note: r.note,
        createdAt: r.created_at,
        resolvedAt: r.resolved_at,
        resolution: r.resolution,
        reporterName: r.reporter_name,
        team: { id: r.team_id, name: r.team_name },
        thread: { id: r.thread_id, title: r.thread_title },
        post: {
          id: r.post_id,
          body: r.post_body,
          hidden: r.post_hidden,
          createdAt: r.post_created_at,
          authorName: r.post_author,
        },
      })),
    };
  });

  app.post('/moderation/reports/:id/resolve', async (req) => {
    const actor = requireActor(req);
    const { id } = parse(IdParams, req.params);
    const { action } = parse(ResolveBody, req.body);
    const now = clock.now();
    await db.tx(async (q) => {
      const { rows } = await q.query<{ post_id: string; team_id: string }>(
        'SELECT post_id, team_id FROM forum_reports WHERE id = $1 FOR UPDATE',
        [id],
      );
      const report = rows[0];
      if (!report) throw notFound('Reporte');
      if (!policy.resolveReport(actor, report.team_id)) throw forbiddenTeam();
      if (action === 'hide') {
        await hidePost(q, actor, report.post_id, report.team_id, true, now);
      } else {
        await q.query(
          `UPDATE forum_reports SET resolved_at = $2, resolved_by = $3, resolution = 'dismissed'
            WHERE post_id = $1 AND resolved_at IS NULL`,
          [report.post_id, now, actor.id],
        );
        await audit(q, { actorId: actor.id, action: 'report.dismissed', targetType: 'report', targetId: id, teamId: report.team_id });
      }
    });
    return { ok: true };
  });
}

import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { audit, requireActor } from '../../deps.js';
import type { Queryable } from '../../db/db.js';
import { assertCanPost, editableUntil, isWithinEditWindow } from '../../domain/forum-rules.js';
import { policy, type Actor } from '../../domain/permissions.js';
import { AppError, forbiddenTeam, notFound } from '../../lib/errors.js';
import { decodeCursor, toPage } from '../../lib/pagination.js';
import { IdParams, parse, plainText } from '../../lib/validation.js';

const PageQuery = z.object({
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(25),
});
const NewThreadBody = z.object({ title: plainText(3, 140), body: plainText(1, 5000) });
const PostBody = z.object({ body: plainText(1, 5000) });
const ReportBody = z.object({
  reason: z.enum(['spam', 'ofensivo', 'acoso', 'otro']),
  note: plainText(0, 500).optional(),
});
const PinBody = z.object({ pinned: z.boolean() });

interface ThreadRow {
  id: string;
  team_id: string;
  title: string;
  pinned: boolean;
  hidden: boolean;
  post_count: number;
  last_post_at: Date;
  created_at: Date;
  author_id: string | null;
  author_name: string | null;
}

interface PostRow {
  id: string;
  thread_id: string;
  team_id: string;
  body: string | null;
  hidden: boolean;
  created_at: Date;
  edited_at: Date | null;
  deleted_at: Date | null;
  author_id: string | null;
  author_name: string | null;
}

const THREAD_SELECT = `
  SELECT th.id, th.team_id, th.title, th.pinned, th.hidden, th.post_count, th.last_post_at, th.created_at,
         CASE WHEN u.deleted_at IS NULL THEN u.id END AS author_id,
         CASE WHEN u.deleted_at IS NULL THEN u.display_name END AS author_name
    FROM forum_threads th LEFT JOIN users u ON u.id = th.author_id`;

const POST_SELECT = `
  SELECT p.id, p.thread_id, p.team_id, p.body, p.hidden, p.created_at, p.edited_at, p.deleted_at,
         CASE WHEN u.deleted_at IS NULL THEN u.id END AS author_id,
         CASE WHEN u.deleted_at IS NULL THEN u.display_name END AS author_name
    FROM forum_posts p LEFT JOIN users u ON u.id = p.author_id`;

function threadView(r: ThreadRow) {
  return {
    id: r.id,
    teamId: r.team_id,
    title: r.title,
    pinned: r.pinned,
    hidden: r.hidden,
    postCount: r.post_count,
    lastPostAt: r.last_post_at,
    createdAt: r.created_at,
    // null = cuenta borrada y anonimizada: la app muestra "Usuario eliminado".
    author: r.author_id ? { id: r.author_id, displayName: r.author_name } : null,
  };
}

/** Un visitante nunca recibe el texto de un mensaje oculto; el editor del equipo sí, para poder restaurarlo. */
function postView(r: PostRow, canModerate: boolean) {
  const state = r.deleted_at ? 'deleted' : r.hidden ? 'hidden' : 'visible';
  return {
    id: r.id,
    threadId: r.thread_id,
    state,
    body: state === 'visible' || (state === 'hidden' && canModerate) ? r.body : null,
    createdAt: r.created_at,
    editedAt: r.edited_at,
    editableUntil: editableUntil(new Date(r.created_at)),
    author: r.author_id ? { id: r.author_id, displayName: r.author_name } : null,
  };
}

/** RNF-10. Bloquea la fila del usuario para que dos peticiones simultáneas no se salten el cupo. */
async function enforcePostingRate(q: Queryable, actor: Actor, now: Date) {
  await q.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [actor.id]);
  const hourAgo = new Date(now.getTime() - 3_600_000);
  const { rows } = await q.query<{ last: Date | null; n: number }>(
    `SELECT max(created_at) AS last, count(*)::int AS n
       FROM forum_posts WHERE author_id = $1 AND created_at > $2`,
    [actor.id, hourAgo],
  );
  const h = rows[0]!;
  assertCanPost({ lastPostAt: h.last ? new Date(h.last) : null, postsLastHour: h.n }, now);
}

export async function forumRoutes(app: FastifyInstance) {
  const { db, clock } = app.deps;

  async function loadThread(id: string) {
    const { rows } = await db.query<ThreadRow>(`${THREAD_SELECT} WHERE th.id = $1`, [id]);
    return rows[0] ?? null;
  }

  // RF-12. Lectura libre. Los hilos fijados van arriba en la primera página.
  app.get('/teams/:id/forum/threads', async (req, reply) => {
    const { id: teamId } = parse(IdParams, req.params);
    const q = parse(PageQuery, req.query);
    const canModerate = policy.moderateForum(req.actor, teamId);
    const cursor = decodeCursor(q.cursor);
    const params: unknown[] = [teamId, canModerate];
    let cursorSql = '';
    if (cursor) {
      params.push(cursor.at, cursor.id);
      cursorSql = `AND (th.last_post_at, th.id) < ($3::timestamptz, $4::uuid)`;
    }
    params.push(q.limit + 1);
    const { rows } = await db.query<ThreadRow>(
      `${THREAD_SELECT}
        WHERE th.team_id = $1 AND NOT th.pinned AND ($2::boolean OR NOT th.hidden) ${cursorSql}
        ORDER BY th.last_post_at DESC, th.id DESC LIMIT $${params.length}`,
      params,
    );
    const pinned = cursor
      ? []
      : (
          await db.query<ThreadRow>(
            `${THREAD_SELECT} WHERE th.team_id = $1 AND th.pinned AND ($2::boolean OR NOT th.hidden)
              ORDER BY th.last_post_at DESC`,
            [teamId, canModerate],
          )
        ).rows;
    reply.header('Cache-Control', 'private, no-cache');
    const page = toPage(rows, q.limit, (r) => ({ at: new Date(r.last_post_at), id: r.id }));
    return { pinned: pinned.map(threadView), items: page.items.map(threadView), nextCursor: page.nextCursor };
  });

  // RF-13. Publicar exige cuenta.
  app.post('/teams/:id/forum/threads', async (req, reply) => {
    const actor = requireActor(req);
    const { id: teamId } = parse(IdParams, req.params);
    const body = parse(NewThreadBody, req.body);
    const now = clock.now();
    const threadId = await db.tx(async (q) => {
      const { rows: team } = await q.query('SELECT 1 FROM teams WHERE id = $1', [teamId]);
      if (!team.length) throw notFound('Equipo');
      await enforcePostingRate(q, actor, now);
      const { rows } = await q.query<{ id: string }>(
        `INSERT INTO forum_threads (team_id, author_id, title, post_count, last_post_at, created_at)
         VALUES ($1, $2, $3, 1, $4, $4) RETURNING id`,
        [teamId, actor.id, body.title, now],
      );
      const id = rows[0]!.id;
      await q.query(
        `INSERT INTO forum_posts (thread_id, team_id, author_id, body, created_at) VALUES ($1, $2, $3, $4, $5)`,
        [id, teamId, actor.id, body.body, now],
      );
      return id;
    });
    reply.code(201);
    return threadView((await loadThread(threadId))!);
  });

  app.get('/forum/threads/:id', async (req, reply) => {
    const { id } = parse(IdParams, req.params);
    const thread = await loadThread(id);
    if (!thread || (thread.hidden && !policy.moderateForum(req.actor, thread.team_id))) throw notFound('Hilo');
    reply.header('Cache-Control', 'private, no-cache');
    return threadView(thread);
  });

  app.get('/forum/threads/:id/posts', async (req, reply) => {
    const { id } = parse(IdParams, req.params);
    const q = parse(PageQuery, req.query);
    const thread = await loadThread(id);
    const canModerate = !!thread && policy.moderateForum(req.actor, thread.team_id);
    if (!thread || (thread.hidden && !canModerate)) throw notFound('Hilo');
    const cursor = decodeCursor(q.cursor);
    const params: unknown[] = [id];
    let cursorSql = '';
    if (cursor) {
      params.push(cursor.at, cursor.id);
      cursorSql = 'AND (p.created_at, p.id) > ($2::timestamptz, $3::uuid)';
    }
    params.push(q.limit + 1);
    const { rows } = await db.query<PostRow>(
      `${POST_SELECT} WHERE p.thread_id = $1 ${cursorSql} ORDER BY p.created_at, p.id LIMIT $${params.length}`,
      params,
    );
    const page = toPage(rows, q.limit, (r) => ({ at: new Date(r.created_at), id: r.id }));
    reply.header('Cache-Control', 'private, no-cache');
    return { items: page.items.map((r) => postView(r, canModerate)), nextCursor: page.nextCursor };
  });

  app.post('/forum/threads/:id/posts', async (req, reply) => {
    const actor = requireActor(req);
    const { id } = parse(IdParams, req.params);
    const body = parse(PostBody, req.body);
    const now = clock.now();
    const postId = await db.tx(async (q) => {
      const { rows } = await q.query<{ team_id: string; hidden: boolean }>(
        'SELECT team_id, hidden FROM forum_threads WHERE id = $1 FOR UPDATE',
        [id],
      );
      const thread = rows[0];
      if (!thread || (thread.hidden && !policy.moderateForum(actor, thread.team_id))) throw notFound('Hilo');
      await enforcePostingRate(q, actor, now);
      const { rows: inserted } = await q.query<{ id: string }>(
        `INSERT INTO forum_posts (thread_id, team_id, author_id, body, created_at) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [id, thread.team_id, actor.id, body.body, now],
      );
      await q.query('UPDATE forum_threads SET post_count = post_count + 1, last_post_at = $2 WHERE id = $1', [id, now]);
      return inserted[0]!.id;
    });
    const { rows } = await db.query<PostRow>(`${POST_SELECT} WHERE p.id = $1`, [postId]);
    reply.code(201);
    return postView(rows[0]!, false);
  });

  // RF-14. El autor edita o borra lo suyo durante 15 minutos.
  async function loadOwnEditablePost(q: Queryable, actor: Actor, postId: string, now: Date) {
    const { rows } = await q.query<{ author_id: string | null; created_at: Date; hidden: boolean; deleted_at: Date | null }>(
      'SELECT author_id, created_at, hidden, deleted_at FROM forum_posts WHERE id = $1 FOR UPDATE',
      [postId],
    );
    const post = rows[0];
    if (!post || post.deleted_at) throw notFound('Mensaje');
    if (post.author_id !== actor.id) throw new AppError(403, 'FORBIDDEN', 'Solo el autor puede cambiar este mensaje');
    if (post.hidden) throw new AppError(409, 'CONFLICT', 'El mensaje está oculto por moderación');
    if (!isWithinEditWindow(new Date(post.created_at), now)) {
      throw new AppError(403, 'EDIT_WINDOW_EXPIRED', 'Ya pasaron los 15 minutos para editar o borrar');
    }
  }

  app.patch('/forum/posts/:id', async (req) => {
    const actor = requireActor(req);
    const { id } = parse(IdParams, req.params);
    const body = parse(PostBody, req.body);
    const now = clock.now();
    await db.tx(async (q) => {
      await loadOwnEditablePost(q, actor, id, now);
      await q.query('UPDATE forum_posts SET body = $2, edited_at = $3 WHERE id = $1', [id, body.body, now]);
    });
    const { rows } = await db.query<PostRow>(`${POST_SELECT} WHERE p.id = $1`, [id]);
    return postView(rows[0]!, false);
  });

  app.delete('/forum/posts/:id', async (req, reply) => {
    const actor = requireActor(req);
    const { id } = parse(IdParams, req.params);
    const now = clock.now();
    await db.tx(async (q) => {
      await loadOwnEditablePost(q, actor, id, now);
      await q.query('UPDATE forum_posts SET body = NULL, deleted_at = $2 WHERE id = $1', [id, now]);
    });
    reply.code(204);
  });

  // RF-16. Cualquier usuario con cuenta reporta; un reporte por persona y mensaje.
  app.post('/forum/posts/:id/report', { config: { rateLimit: { max: 20, timeWindow: '1 hour' } } }, async (req, reply) => {
    const actor = requireActor(req);
    const { id } = parse(IdParams, req.params);
    const body = parse(ReportBody, req.body);
    const { rows } = await db.query<{ team_id: string }>('SELECT team_id FROM forum_posts WHERE id = $1 AND deleted_at IS NULL', [id]);
    const post = rows[0];
    if (!post) throw notFound('Mensaje');
    await db.query(
      `INSERT INTO forum_reports (post_id, team_id, reporter_id, reason, note, created_at)
       VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (post_id, reporter_id) DO NOTHING`,
      [id, post.team_id, actor.id, body.reason, body.note || null, clock.now()],
    );
    reply.code(202);
    return { ok: true };
  });

  // RF-15. Moderación: solo el editor de ESE equipo.
  async function moderatePost(actor: Actor, postId: string, hide: boolean) {
    const now = clock.now();
    await db.tx(async (q) => {
      const { rows } = await q.query<{ team_id: string }>('SELECT team_id FROM forum_posts WHERE id = $1 FOR UPDATE', [postId]);
      const post = rows[0];
      if (!post) throw notFound('Mensaje');
      if (!policy.moderateForum(actor, post.team_id)) throw forbiddenTeam();
      await hidePost(q, actor, postId, post.team_id, hide, now);
    });
  }

  app.post('/forum/posts/:id/hide', async (req) => {
    const { id } = parse(IdParams, req.params);
    await moderatePost(requireActor(req), id, true);
    return { ok: true };
  });

  app.post('/forum/posts/:id/restore', async (req) => {
    const { id } = parse(IdParams, req.params);
    await moderatePost(requireActor(req), id, false);
    return { ok: true };
  });

  async function moderateThread(actor: Actor, threadId: string, change: { pinned?: boolean; hidden?: boolean }) {
    const now = clock.now();
    await db.tx(async (q) => {
      const { rows } = await q.query<{ team_id: string }>('SELECT team_id FROM forum_threads WHERE id = $1 FOR UPDATE', [
        threadId,
      ]);
      const thread = rows[0];
      if (!thread) throw notFound('Hilo');
      if (!policy.moderateForum(actor, thread.team_id)) throw forbiddenTeam();
      if (change.pinned !== undefined) {
        await q.query('UPDATE forum_threads SET pinned = $2 WHERE id = $1', [threadId, change.pinned]);
      }
      if (change.hidden !== undefined) {
        await q.query(
          `UPDATE forum_threads SET hidden = $2, hidden_by = CASE WHEN $2 THEN $3::uuid END,
                  hidden_at = CASE WHEN $2 THEN $4::timestamptz END WHERE id = $1`,
          [threadId, change.hidden, actor.id, now],
        );
      }
      await audit(q, {
        actorId: actor.id,
        action: change.pinned !== undefined ? (change.pinned ? 'thread.pinned' : 'thread.unpinned') : change.hidden ? 'thread.hidden' : 'thread.restored',
        targetType: 'thread',
        targetId: threadId,
        teamId: thread.team_id,
      });
    });
  }

  app.post('/forum/threads/:id/pin', async (req) => {
    const { id } = parse(IdParams, req.params);
    const { pinned } = parse(PinBody, req.body);
    await moderateThread(requireActor(req), id, { pinned });
    return { ok: true };
  });

  app.post('/forum/threads/:id/hide', async (req) => {
    const { id } = parse(IdParams, req.params);
    await moderateThread(requireActor(req), id, { hidden: true });
    return { ok: true };
  });

  app.post('/forum/threads/:id/restore', async (req) => {
    const { id } = parse(IdParams, req.params);
    await moderateThread(requireActor(req), id, { hidden: false });
    return { ok: true };
  });
}

/** Ocultar resuelve también los reportes abiertos de ese mensaje. */
export async function hidePost(q: Queryable, actor: Actor, postId: string, teamId: string, hide: boolean, now: Date) {
  await q.query(
    `UPDATE forum_posts SET hidden = $2, hidden_by = CASE WHEN $2 THEN $3::uuid END,
            hidden_at = CASE WHEN $2 THEN $4::timestamptz END WHERE id = $1`,
    [postId, hide, actor.id, now],
  );
  if (hide) {
    await q.query(
      `UPDATE forum_reports SET resolved_at = $2, resolved_by = $3, resolution = 'hidden'
        WHERE post_id = $1 AND resolved_at IS NULL`,
      [postId, now, actor.id],
    );
  }
  await audit(q, { actorId: actor.id, action: hide ? 'post.hidden' : 'post.restored', targetType: 'post', targetId: postId, teamId });
}

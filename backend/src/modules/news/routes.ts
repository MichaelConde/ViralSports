import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { audit, requireActor } from '../../deps.js';
import type { Queryable } from '../../db/db.js';
import { policy } from '../../domain/permissions.js';
import { forbiddenTeam, notFound } from '../../lib/errors.js';
import { HttpUrl, IdParams, MediaPath, parse, plainText } from '../../lib/validation.js';
import { getNews, listNews } from './news-repo.js';

const ListQuery = z.object({
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

const NewsFields = {
  title: plainText(5, 160),
  summary: plainText(0, 300),
  body: plainText(1, 20_000),
  coverImagePath: MediaPath.nullable().optional(),
  relatedTeamIds: z.array(z.uuid()).max(10).default([]),
  // Nota propia basada en otro medio: se cita y se enlaza. Nombre y URL van juntos.
  sourceName: plainText(2, 80).nullable().optional(),
  sourceUrl: HttpUrl.nullable().optional(),
  status: z.enum(['draft', 'published']).default('published'),
};

const CreateBody = z
  .object({ teamId: z.uuid(), ...NewsFields })
  .refine((b) => !!b.sourceName === !!b.sourceUrl, { message: 'Fuente: nombre y enlace van juntos' });
const PatchBody = z
  .object(NewsFields)
  .partial()
  .refine((b) => (b.sourceName === undefined) === (b.sourceUrl === undefined), {
    message: 'Fuente: nombre y enlace van juntos',
  });

async function setTeams(q: Queryable, newsId: string, primaryTeamId: string, related: string[]) {
  await q.query('DELETE FROM news_teams WHERE news_id = $1', [newsId]);
  const ids = [primaryTeamId, ...related.filter((t) => t !== primaryTeamId)];
  const { rows } = await q.query<{ id: string }>('SELECT id FROM teams WHERE id = ANY($1::uuid[])', [ids]);
  if (rows.length !== new Set(ids).size) throw notFound('Equipo relacionado');
  for (const teamId of new Set(ids)) {
    await q.query('INSERT INTO news_teams (news_id, team_id, is_primary) VALUES ($1, $2, $3)', [
      newsId,
      teamId,
      teamId === primaryTeamId,
    ]);
  }
}

export async function newsRoutes(app: FastifyInstance) {
  const { db, clock } = app.deps;

  app.get('/news', async (req, reply) => {
    const q = parse(ListQuery, req.query);
    reply.header('Cache-Control', 'public, max-age=30');
    return listNews(db, { cursor: q.cursor, limit: q.limit });
  });

  app.get('/teams/:id/news', async (req, reply) => {
    const { id } = parse(IdParams, req.params);
    const q = parse(ListQuery, req.query);
    reply.header('Cache-Control', 'public, max-age=30');
    return listNews(db, { teamIds: [id], cursor: q.cursor, limit: q.limit });
  });

  // RF-04. Los borradores solo los ve un editor del equipo principal.
  app.get('/news/:id', async (req, reply) => {
    const { id } = parse(IdParams, req.params);
    const news = await getNews(db, id);
    if (!news) throw notFound('Noticia');
    if (news.status !== 'published') {
      if (!policy.writeNews(req.actor, news.team.id)) throw notFound('Noticia');
      reply.header('Cache-Control', 'private, no-store');
    } else {
      reply.header('Cache-Control', 'public, max-age=60');
    }
    return news;
  });

  // RF-05. Solo un editor del equipo principal crea la noticia.
  app.post('/news', async (req, reply) => {
    const actor = requireActor(req);
    const body = parse(CreateBody, req.body);
    if (!policy.writeNews(actor, body.teamId)) throw forbiddenTeam();
    const now = clock.now();
    const id = await db.tx(async (q) => {
      const { rows } = await q.query<{ id: string }>(
        `INSERT INTO news (team_id, author_id, title, summary, body, cover_image_path, source_name, source_url,
                           status, published_at, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $11) RETURNING id`,
        [
          body.teamId,
          actor.id,
          body.title,
          body.summary,
          body.body,
          body.coverImagePath ?? null,
          body.sourceName ?? null,
          body.sourceUrl ?? null,
          body.status,
          body.status === 'published' ? now : null,
          now,
        ],
      );
      const newsId = rows[0]!.id;
      await setTeams(q, newsId, body.teamId, body.relatedTeamIds);
      await audit(q, { actorId: actor.id, action: 'news.created', targetType: 'news', targetId: newsId, teamId: body.teamId });
      return newsId;
    });
    reply.code(201);
    return getNews(db, id);
  });

  app.patch('/news/:id', async (req) => {
    const actor = requireActor(req);
    const { id } = parse(IdParams, req.params);
    const body = parse(PatchBody, req.body);
    const now = clock.now();
    await db.tx(async (q) => {
      const { rows } = await q.query<{ team_id: string; status: string; published_at: Date | null }>(
        'SELECT team_id, status, published_at FROM news WHERE id = $1 FOR UPDATE',
        [id],
      );
      const current = rows[0];
      if (!current) throw notFound('Noticia');
      if (!policy.writeNews(actor, current.team_id)) throw forbiddenTeam();

      const sets: string[] = [];
      const params: unknown[] = [id];
      const set = (column: string, value: unknown) => {
        params.push(value);
        sets.push(`${column} = $${params.length}`);
      };
      if (body.title !== undefined) set('title', body.title);
      if (body.summary !== undefined) set('summary', body.summary);
      if (body.body !== undefined) set('body', body.body);
      if (body.coverImagePath !== undefined) set('cover_image_path', body.coverImagePath);
      if (body.sourceName !== undefined) set('source_name', body.sourceName);
      if (body.sourceUrl !== undefined) set('source_url', body.sourceUrl);
      if (body.status !== undefined) {
        set('status', body.status);
        if (body.status === 'published' && !current.published_at) set('published_at', now);
      }
      set('updated_at', now);
      await q.query(`UPDATE news SET ${sets.join(', ')} WHERE id = $1`, params);
      if (body.relatedTeamIds) await setTeams(q, id, current.team_id, body.relatedTeamIds);
      await audit(q, { actorId: actor.id, action: 'news.updated', targetType: 'news', targetId: id, teamId: current.team_id });
    });
    return getNews(db, id);
  });

  app.delete('/news/:id', async (req, reply) => {
    const actor = requireActor(req);
    const { id } = parse(IdParams, req.params);
    await db.tx(async (q) => {
      const { rows } = await q.query<{ team_id: string }>('SELECT team_id FROM news WHERE id = $1 FOR UPDATE', [id]);
      const current = rows[0];
      if (!current) throw notFound('Noticia');
      if (!policy.writeNews(actor, current.team_id)) throw forbiddenTeam();
      await q.query('DELETE FROM news WHERE id = $1', [id]);
      await audit(q, { actorId: actor.id, action: 'news.deleted', targetType: 'news', targetId: id, teamId: current.team_id });
    });
    reply.code(204);
  });
}

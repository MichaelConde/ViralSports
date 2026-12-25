import type { FastifyInstance, FastifyRequest } from 'fastify';
import { audit, requireActor } from '../../../deps.js';
import { isAdmin, policy, type Actor } from '../../../domain/permissions.js';
import { AppError, forbidden, forbiddenTeam, notFound } from '../../../lib/errors.js';
import { parse } from '../../../lib/validation.js';
import { dataSourceOf } from '../../../provider/attribution.js';
import { activationProblems, fieldsToPurge } from '../domain/policy.js';
import type { NewsSource } from '../domain/types.js';
import { createNewsIngest, listExternalNews } from '../index.js';
import { TooSoonError } from '../ingest/ingest-service.js';
import { ArticleRepo } from '../repo/article-repo.js';
import { inputToSourceShape, SourceRepo, sourceToInput, type SourceInput } from '../repo/source-repo.js';
import { aliasesSchema, listQuerySchema, reasonSchema, sourceCreateSchema, sourcePatchSchema, untagParams, uuidParam } from './schemas.js';
import { toAdminSource, toPublicArticle } from './serializer.js';

const notActivatable = (problems: string[]) =>
  new AppError(422, 'NOT_ACTIVATABLE', 'La fuente no se puede activar con esta configuración', { problems });

/**
 * Noticias de medios externos (ADR-002). Lectura pública sin cuenta; alta, cambios y retiradas solo
 * para administración; el editor de un equipo puede quitar una etiqueta mal puesta.
 */
export async function externalNewsRoutes(app: FastifyInstance) {
  const { db, config, clock } = app.deps;
  const ingest = app.deps.newsIngest ?? createNewsIngest(config, db, clock);
  const sources = new SourceRepo(db);
  const articles = new ArticleRepo(db);
  const policyCtx = { blockedHosts: config.NEWS_BLOCKED_HOSTS, commercialMode: config.APP_COMMERCIAL_MODE };
  const adminView = (s: NewsSource) =>
    toAdminSource(s, { ...policyCtx, now: clock.now(), apiKeyConfigured: ingest.secretConfigured(s.apiKeyEnv) });
  const requireAdmin = (req: FastifyRequest): Actor => {
    const actor = requireActor(req);
    if (!isAdmin(actor)) throw forbidden();
    return actor;
  };
  const sourceOr404 = async (id: string) => {
    const s = await sources.get(id);
    if (!s) throw notFound('Fuente');
    return s;
  };

  // ── Público (RF-21, RF-22, RF-24) ──

  app.get('/external-news', async (req, reply) => {
    const q = parse(listQuerySchema, req.query);
    const page = await listExternalNews(db, {
      teamSlug: q.team ?? null,
      cursor: q.cursor ?? null,
      limit: q.limit,
      commercialMode: config.APP_COMMERCIAL_MODE,
    });
    if (page === 'invalid_cursor') throw new AppError(400, 'VALIDATION_FAILED', 'Cursor no válido');
    reply.header('Cache-Control', 'public, max-age=60');
    return page;
  });

  app.get('/external-news/:id', async (req, reply) => {
    const p = uuidParam.safeParse(req.params);
    if (!p.success) throw notFound('Noticia externa');
    const row = await articles.getPublic(p.data.id, config.APP_COMMERCIAL_MODE);
    if (!row) throw notFound('Noticia externa');
    const teams = await articles.teamsFor([row.id]);
    reply.header('Cache-Control', 'public, max-age=60');
    return toPublicArticle(row, teams.get(row.id) ?? []);
  });

  /** Página «Fuentes y créditos»: qué medios se usan y bajo qué licencia. */
  app.get('/sources', async (_req, reply) => {
    const list = await sources.list();
    const { rows: providers } = await db.query<{ provider: string }>(
      'SELECT DISTINCT provider FROM competitions WHERE active AND provider IS NOT NULL ORDER BY provider',
    );
    reply.header('Cache-Control', 'public, max-age=300');
    return {
      dataSources: providers.map((p) => dataSourceOf(p.provider)).filter((d) => d !== null),
      items: list
        .filter((s) => s.enabled && (!config.APP_COMMERCIAL_MODE || s.policy.commercialUseAllowed))
        .map((s) => ({
          slug: s.slug,
          name: s.name,
          homepageUrl: s.homepageUrl,
          contentMode: s.policy.content,
          licenseName: s.policy.licenseName,
          licenseUrl: s.policy.licenseUrl,
        })),
    };
  });

  // ── Editor de equipo: el emparejado automático por nombre puede fallar ──

  app.delete('/teams/:teamId/external-news/:articleId', async (req, reply) => {
    const actor = requireActor(req);
    const { teamId, articleId } = parse(untagParams, req.params);
    if (!policy.untagExternal(actor, teamId)) throw forbiddenTeam();
    await db.tx(async (q) => {
      await q.query('DELETE FROM external_article_teams WHERE article_id = $1 AND team_id = $2', [articleId, teamId]);
      await audit(q, { actorId: actor.id, action: 'external.untagged', targetType: 'external_article', targetId: articleId, teamId });
    });
    reply.code(204);
  });

  // ── Administración (RF-20, RF-23) ──

  app.get('/admin/sources', async (req) => {
    requireAdmin(req);
    return { items: (await sources.list()).map(adminView) };
  });

  app.post('/admin/sources', async (req, reply) => {
    const actor = requireAdmin(req);
    const input = parse(sourceCreateSchema, req.body) as SourceInput;
    if (await sources.getBySlug(input.slug)) throw new AppError(409, 'CONFLICT', 'Ya existe una fuente con ese identificador');
    if (input.enabled) {
      const problems = activationProblems(inputToSourceShape(input), policyCtx);
      if (problems.length) throw notActivatable(problems);
    }
    const created = await sources.create(input);
    await audit(db, {
      actorId: actor.id,
      action: 'news_source.created',
      targetType: 'news_source',
      targetId: created.id,
      meta: { slug: created.slug, contentPolicy: created.policy.content, enabled: created.enabled },
    });
    reply.code(201);
    return adminView(created);
  });

  app.patch('/admin/sources/:id', async (req) => {
    const actor = requireAdmin(req);
    const { id } = parse(uuidParam, req.params);
    const patch = parse(sourcePatchSchema, req.body) as Partial<SourceInput>;
    const existing = await sourceOr404(id);
    const merged: SourceInput = { ...sourceToInput(existing), ...patch };
    if (merged.enabled) {
      const problems = activationProblems(inputToSourceShape(merged), policyCtx);
      if (problems.length) throw notActivatable(problems);
    }
    if (patch.slug && patch.slug !== existing.slug && (await sources.getBySlug(patch.slug))) {
      throw new AppError(409, 'CONFLICT', 'Ya existe una fuente con ese identificador');
    }
    const updated = await sources.update(existing.id, patch);
    if (!updated) throw notFound('Fuente');
    // Si la licencia se endurece, lo ya guardado se recorta ahora, no en la próxima ingesta.
    await articles.purgeFields(updated.id, fieldsToPurge(existing.policy, updated.policy), updated.policy.maxExcerptChars);
    await audit(db, {
      actorId: actor.id,
      action: 'news_source.updated',
      targetType: 'news_source',
      targetId: updated.id,
      meta: { fields: Object.keys(patch) },
    });
    return adminView(updated);
  });

  /** Retirada total a petición del medio: se desactiva y se borra todo lo guardado. */
  app.post('/admin/sources/:id/takedown', async (req) => {
    const actor = requireAdmin(req);
    const { id } = parse(uuidParam, req.params);
    const { reason } = parse(reasonSchema, req.body);
    await sourceOr404(id);
    const updated = await sources.update(id, { enabled: false }, { disabledReason: reason });
    if (!updated) throw notFound('Fuente');
    const deleted = await articles.deleteBySource(updated.id);
    await audit(db, { actorId: actor.id, action: 'news_source.takedown', targetType: 'news_source', targetId: id, meta: { reason, deleted } });
    return { source: adminView(updated), deletedArticles: deleted };
  });

  app.post('/admin/sources/:id/poll', async (req) => {
    requireAdmin(req);
    const { id } = parse(uuidParam, req.params);
    await sourceOr404(id);
    try {
      return await ingest.pollNow(id);
    } catch (err) {
      if (err instanceof TooSoonError) {
        const wait = Math.max(1, Math.ceil((err.retryAt.getTime() - clock.now().getTime()) / 1000));
        throw new AppError(429, 'RATE_LIMITED', err.message, { retryAt: err.retryAt.toISOString() }, wait);
      }
      throw err;
    }
  });

  app.get('/admin/sources/:id/polls', async (req) => {
    requireAdmin(req);
    const { id } = parse(uuidParam, req.params);
    await sourceOr404(id);
    return { items: await sources.listPolls(id, 50) };
  });

  /** Retirada de una pieza concreta. No vuelve a entrar en la siguiente ingesta. */
  app.post('/admin/external-news/:id/suppress', async (req, reply) => {
    const actor = requireAdmin(req);
    const { id } = parse(uuidParam, req.params);
    const { reason } = parse(reasonSchema, req.body);
    if (!(await articles.suppress(id, reason))) throw notFound('Noticia externa');
    await audit(db, { actorId: actor.id, action: 'external.suppressed', targetType: 'external_article', targetId: id, meta: { reason } });
    reply.code(204);
  });

  /** Alias de un equipo para el etiquetado automático. Sustituye la lista completa. */
  app.put('/admin/teams/:id/aliases', async (req) => {
    const actor = requireAdmin(req);
    const { id } = parse(uuidParam, req.params);
    const { aliases } = parse(aliasesSchema, req.body);
    const unique = [...new Set(aliases)];
    await db.tx(async (q) => {
      const { rows } = await q.query('SELECT 1 FROM teams WHERE id = $1', [id]);
      if (rows.length === 0) throw notFound('Equipo');
      await q.query('DELETE FROM team_aliases WHERE team_id = $1', [id]);
      for (const alias of unique) await q.query('INSERT INTO team_aliases (team_id, alias) VALUES ($1, $2)', [id, alias]);
      await audit(q, { actorId: actor.id, action: 'team.aliases_updated', targetType: 'team', targetId: id, teamId: id, meta: { aliases: unique } });
    });
    return { aliases: unique };
  });
}

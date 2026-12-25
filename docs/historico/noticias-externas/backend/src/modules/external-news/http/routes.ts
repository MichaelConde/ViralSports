import type { FastifyInstance } from 'fastify';
import type { Db } from '../../../db/db.js';
import { requireRole } from '../../../auth.js';
import { activationProblems, fieldsToPurge } from '../domain/policy.js';
import type { IngestService } from '../ingest/ingest-service.js';
import { TooSoonError } from '../ingest/ingest-service.js';
import { ArticleRepo } from '../repo/article-repo.js';
import { inputToSourceShape, SourceRepo, sourceToInput, type SourceInput } from '../repo/source-repo.js';
import { formatZodError, listQuerySchema, reasonSchema, sourceCreateSchema, sourcePatchSchema, uuidParam } from './schemas.js';
import { decodeCursor, encodeCursor, toAdminSource, toPublicArticle } from './serializer.js';

export interface ExternalNewsRouteDeps {
  db: Db;
  ingest: IngestService;
  blockedHosts: readonly string[];
  commercialMode: boolean;
  secret: (envName: string) => string | undefined;
  now?: () => Date;
}

const NOT_FOUND = { error: 'no_encontrado', message: 'No encontramos esa noticia.' };
const SOURCE_NOT_FOUND = { error: 'no_encontrado', message: 'No encontramos esa fuente.' };

export async function externalNewsRoutes(app: FastifyInstance, deps: ExternalNewsRouteDeps): Promise<void> {
  const sources = new SourceRepo(deps.db);
  const articles = new ArticleRepo(deps.db);
  const now = deps.now ?? (() => new Date());
  const policyCtx = { blockedHosts: deps.blockedHosts, commercialMode: deps.commercialMode };
  const adminView = (s: Awaited<ReturnType<SourceRepo['get']>> & object) =>
    toAdminSource(s, { ...policyCtx, now: now(), apiKeyConfigured: s.apiKeyEnv ? Boolean(deps.secret(s.apiKeyEnv)) : false });

  // ---------- Público: lectura sin cuenta (RF-19) ----------

  app.get('/v1/external-news', async (request, reply) => {
    const q = listQuerySchema.safeParse(request.query);
    if (!q.success) return reply.code(400).send(formatZodError(q.error));
    const cursor = decodeCursor(q.data.cursor);
    if (cursor === 'invalid') return reply.code(400).send({ error: 'cursor_no_valido', message: 'El cursor de paginación no es válido.' });

    const rows = await articles.listPublic({ teamSlug: q.data.team ?? null, cursor, limit: q.data.limit + 1, commercialMode: deps.commercialMode });
    const page = rows.slice(0, q.data.limit);
    const teams = await articles.teamsFor(page.map((r) => r.id));
    const last = page.at(-1);
    reply.header('cache-control', 'public, max-age=60');
    return {
      items: page.map((r) => toPublicArticle(r, teams.get(r.id) ?? [])),
      nextCursor: rows.length > q.data.limit && last ? encodeCursor({ publishedAt: last.publishedAt, id: last.id }) : null,
    };
  });

  app.get('/v1/external-news/:id', async (request, reply) => {
    const p = uuidParam.safeParse(request.params);
    if (!p.success) return reply.code(404).send(NOT_FOUND);
    const row = await articles.getPublic(p.data.id, deps.commercialMode);
    if (!row) return reply.code(404).send(NOT_FOUND);
    const teams = await articles.teamsFor([row.id]);
    reply.header('cache-control', 'public, max-age=60');
    return toPublicArticle(row, teams.get(row.id) ?? []);
  });

  /** Página de «Fuentes y créditos»: qué medios se usan y bajo qué licencia. */
  app.get('/v1/sources', async (_request, reply) => {
    const list = await sources.list();
    reply.header('cache-control', 'public, max-age=300');
    return list
      .filter((s) => s.enabled && (!deps.commercialMode || s.policy.commercialUseAllowed))
      .map((s) => ({
        slug: s.slug,
        name: s.name,
        homepageUrl: s.homepageUrl,
        contentMode: s.policy.content,
        licenseName: s.policy.licenseName,
        licenseUrl: s.policy.licenseUrl,
      }));
  });

  // ---------- Administración: solo el rol administrador ----------

  await app.register(async (admin) => {
    admin.addHook('preHandler', requireRole('admin'));

    admin.get('/v1/admin/sources', async () => (await sources.list()).map(adminView));

    admin.post('/v1/admin/sources', async (request, reply) => {
      const body = sourceCreateSchema.safeParse(request.body);
      if (!body.success) return reply.code(400).send(formatZodError(body.error));
      const input = body.data as SourceInput;
      if (await sources.getBySlug(input.slug)) {
        return reply.code(409).send({ error: 'slug_en_uso', message: 'Ya existe una fuente con ese identificador.' });
      }
      if (input.enabled) {
        const problems = activationProblems(inputToSourceShape(input), policyCtx);
        if (problems.length) return reply.code(422).send({ error: 'no_activable', message: 'La fuente no se puede activar todavía.', problems });
      }
      const created = await sources.create(input);
      return reply.code(201).send(adminView(created));
    });

    admin.patch('/v1/admin/sources/:id', async (request, reply) => {
      const p = uuidParam.safeParse(request.params);
      if (!p.success) return reply.code(404).send(SOURCE_NOT_FOUND);
      const patch = sourcePatchSchema.safeParse(request.body);
      if (!patch.success) return reply.code(400).send(formatZodError(patch.error));
      const existing = await sources.get(p.data.id);
      if (!existing) return reply.code(404).send(SOURCE_NOT_FOUND);

      const merged: SourceInput = { ...sourceToInput(existing), ...(patch.data as Partial<SourceInput>) };
      if (merged.enabled) {
        const problems = activationProblems(inputToSourceShape(merged), policyCtx);
        if (problems.length) return reply.code(422).send({ error: 'no_activable', message: 'La fuente no se puede activar con esta configuración.', problems });
      }
      const updated = await sources.update(existing.id, patch.data as Partial<SourceInput>);
      if (!updated) return reply.code(404).send(SOURCE_NOT_FOUND);
      // Si la licencia se endurece, lo ya guardado se recorta ahora, no en la próxima ingesta.
      await articles.purgeFields(updated.id, fieldsToPurge(existing.policy, updated.policy), updated.policy.maxExcerptChars);
      return adminView(updated);
    });

    /** Retirada total a petición del medio: se desactiva y se borra todo lo guardado. */
    admin.post('/v1/admin/sources/:id/takedown', async (request, reply) => {
      const p = uuidParam.safeParse(request.params);
      if (!p.success) return reply.code(404).send(SOURCE_NOT_FOUND);
      const body = reasonSchema.safeParse(request.body);
      if (!body.success) return reply.code(400).send(formatZodError(body.error));
      const updated = await sources.update(p.data.id, { enabled: false }, { disabledReason: body.data.reason });
      if (!updated) return reply.code(404).send(SOURCE_NOT_FOUND);
      const deleted = await articles.deleteBySource(updated.id);
      request.log.info({ sourceId: updated.id, deleted }, 'fuente retirada');
      return { source: adminView(updated), deletedArticles: deleted };
    });

    admin.post('/v1/admin/sources/:id/poll', async (request, reply) => {
      const p = uuidParam.safeParse(request.params);
      if (!p.success) return reply.code(404).send(SOURCE_NOT_FOUND);
      try {
        return await deps.ingest.pollNow(p.data.id);
      } catch (err) {
        if (err instanceof TooSoonError) {
          reply.header('retry-after', Math.ceil((err.retryAt.getTime() - now().getTime()) / 1000));
          return reply.code(429).send({ error: 'demasiado_pronto', message: err.message, retryAt: err.retryAt.toISOString() });
        }
        if (err instanceof Error && err.message === 'Fuente no encontrada') return reply.code(404).send(SOURCE_NOT_FOUND);
        throw err;
      }
    });

    admin.get('/v1/admin/sources/:id/polls', async (request, reply) => {
      const p = uuidParam.safeParse(request.params);
      if (!p.success) return reply.code(404).send(SOURCE_NOT_FOUND);
      return sources.listPolls(p.data.id, 50);
    });

    /** Retirada de una pieza concreta. No vuelve a entrar en la siguiente ingesta. */
    admin.post('/v1/admin/external-news/:id/suppress', async (request, reply) => {
      const p = uuidParam.safeParse(request.params);
      if (!p.success) return reply.code(404).send(NOT_FOUND);
      const body = reasonSchema.safeParse(request.body);
      if (!body.success) return reply.code(400).send(formatZodError(body.error));
      const ok = await articles.suppress(p.data.id, body.data.reason);
      if (!ok) return reply.code(404).send(NOT_FOUND);
      return reply.code(204).send();
    });
  });
}

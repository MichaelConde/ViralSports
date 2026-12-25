import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyError, type FastifyServerOptions } from 'fastify';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { authRoutes } from './auth/routes.js';
import { resolveSession } from './auth/sessions.js';
import type { AppDeps } from './deps.js';
import { AppError } from './lib/errors.js';
import { adminRoutes } from './modules/admin/routes.js';
import { catalogRoutes } from './modules/catalog/routes.js';
import { externalNewsRoutes } from './modules/external-news/http/routes.js';
import { forumRoutes } from './modules/forum/routes.js';
import { homeRoutes } from './modules/home/routes.js';
import { matchRoutes } from './modules/matches/routes.js';
import { miscRoutes } from './modules/misc/routes.js';
import { moderationRoutes } from './modules/moderation/routes.js';
import { newsRoutes } from './modules/news/routes.js';

/** Rutas que nunca deben aparecer en logs, aunque alguien suba el nivel a debug (RNF-08). */
export const LOG_REDACT = [
  'req.headers.authorization',
  'req.headers["x-auth-token"]',
  'req.headers.cookie',
  'headers.authorization',
  'headers["x-auth-token"]',
  '*.password',
  '*.newPassword',
  '*.token',
];

export interface BuildOptions {
  logger?: FastifyServerOptions['logger'];
}

export async function buildApp(deps: AppDeps, opts: BuildOptions = {}) {
  const app = Fastify({
    logger: opts.logger ?? { level: deps.config.LOG_LEVEL, redact: LOG_REDACT },
    trustProxy: deps.config.TRUST_PROXY,
    bodyLimit: 256 * 1024,
  });

  app.decorate('deps', deps);
  app.decorateRequest('actor', null);
  app.decorateRequest('sessionId', null);

  await app.register(rateLimit, {
    global: true,
    max: deps.config.RATE_LIMIT_PER_MINUTE,
    timeWindow: '1 minute',
    errorResponseBuilder: (_req, ctx) =>
      new AppError(429, 'RATE_LIMITED', 'Demasiadas peticiones, espera un momento', undefined, Math.ceil(ctx.ttl / 1000)),
  });
  await app.register(multipart);

  const uploadRoot = path.resolve(deps.config.UPLOAD_DIR);
  mkdirSync(uploadRoot, { recursive: true });
  await app.register(fastifyStatic, {
    root: uploadRoot,
    prefix: '/media/',
    decorateReply: false,
    maxAge: '30d',
    immutable: true,
    dotfiles: 'deny',
    index: false,
  });

  // Identidad: token opaco en Authorization. Sin token = visitante (puede leer todo lo público).
  app.addHook('onRequest', async (req) => {
    const header = req.headers.authorization;
    if (!header) return;
    const match = /^Bearer ([A-Za-z0-9_-]{20,200})$/.exec(header);
    if (!match) throw new AppError(401, 'UNAUTHENTICATED', 'Cabecera de autorización no válida');
    const session = await resolveSession(deps.db, match[1]!, deps.clock.now());
    if (!session) throw new AppError(401, 'UNAUTHENTICATED', 'Sesión caducada o cerrada');
    req.actor = session.actor;
    req.sessionId = session.sessionId;
  });

  app.setErrorHandler((err: FastifyError | AppError, req, reply) => {
    if (err instanceof AppError) {
      if (err.retryAfterSeconds) reply.header('Retry-After', String(err.retryAfterSeconds));
      return reply.status(err.status).send({ error: { code: err.code, message: err.message, details: err.details } });
    }
    const fe = err as FastifyError;
    if (fe.code === 'FST_REQ_FILE_TOO_LARGE') {
      return reply.status(413).send({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'Archivo demasiado grande' } });
    }
    if (fe.validation || fe.statusCode === 400 || fe.code === 'FST_ERR_CTP_INVALID_MEDIA_TYPE' || fe.code === 'FST_ERR_CTP_EMPTY_JSON_BODY') {
      return reply.status(400).send({ error: { code: 'VALIDATION_FAILED', message: 'Petición no válida' } });
    }
    if (fe.statusCode === 413) {
      return reply.status(413).send({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'Petición demasiado grande' } });
    }
    req.log.error({ err }, 'error no controlado');
    return reply.status(500).send({ error: { code: 'INTERNAL', message: 'Error interno' } });
  });

  app.setNotFoundHandler((_req, reply) => {
    reply.status(404).send({ error: { code: 'NOT_FOUND', message: 'Ruta no encontrada' } });
  });

  await app.register(
    async (v1) => {
      await v1.register(miscRoutes);
      await v1.register(authRoutes);
      await v1.register(catalogRoutes);
      await v1.register(newsRoutes);
      await v1.register(externalNewsRoutes);
      await v1.register(homeRoutes);
      await v1.register(matchRoutes);
      await v1.register(forumRoutes);
      await v1.register(moderationRoutes);
      await v1.register(adminRoutes);
    },
    { prefix: '/v1' },
  );

  return app;
}

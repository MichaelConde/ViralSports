import Fastify, { type FastifyInstance } from 'fastify';
import { registerAuth } from './auth.js';
import { readSecret, type AppConfig } from './config.js';
import type { Db } from './db/db.js';
import { defaultAdapters } from './modules/external-news/adapters/registry.js';
import { PoliteFetcher, type PoliteFetcherOptions } from './modules/external-news/fetch/polite-fetcher.js';
import { externalNewsRoutes } from './modules/external-news/http/routes.js';
import { IngestService } from './modules/external-news/ingest/ingest-service.js';

export interface AppDeps {
  db: Db;
  config: AppConfig;
  /** Para pruebas: sustituir fetch, reloj y esperas. */
  fetcher?: Partial<PoliteFetcherOptions>;
  secret?: (envName: string) => string | undefined;
  now?: () => Date;
  logger?: boolean;
}

export function buildIngest(deps: AppDeps): IngestService {
  const http = new PoliteFetcher({
    userAgent: deps.config.userAgent,
    blockedHosts: deps.config.blockedHosts,
    ...deps.fetcher,
  });
  return new IngestService({
    db: deps.db,
    adapters: defaultAdapters(),
    http,
    secret: deps.secret ?? readSecret,
    blockedHosts: deps.config.blockedHosts,
    commercialMode: deps.config.commercialMode,
    ...(deps.now ? { now: deps.now } : {}),
  });
}

export async function buildApp(deps: AppDeps): Promise<{ app: FastifyInstance; ingest: IngestService }> {
  const app = Fastify({
    logger: deps.logger ?? false,
    // La cabecera de autorización nunca llega a los logs.
    ...(deps.logger ? { logger: { redact: ['req.headers.authorization', 'req.headers.cookie'] } } : {}),
  });
  await registerAuth(app, deps.config.jwtSecret);
  const ingest = buildIngest(deps);
  await externalNewsRoutes(app, {
    db: deps.db,
    ingest,
    blockedHosts: deps.config.blockedHosts,
    commercialMode: deps.config.commercialMode,
    secret: deps.secret ?? readSecret,
    ...(deps.now ? { now: deps.now } : {}),
  });
  app.get('/health', async () => ({ ok: true }));
  return { app, ingest };
}

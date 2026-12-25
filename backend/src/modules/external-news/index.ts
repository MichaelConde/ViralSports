import type { Config } from '../../config.js';
import type { Db, Queryable } from '../../db/db.js';
import type { Clock } from '../../lib/clock.js';
import { defaultAdapters } from './adapters/registry.js';
import { PoliteFetcher, type PoliteFetcherOptions } from './fetch/polite-fetcher.js';
import { decodeCursor, encodeCursor, toPublicArticle, type PublicExternalArticle } from './http/serializer.js';
import { IngestService } from './ingest/ingest-service.js';
import { ArticleRepo } from './repo/article-repo.js';

export type { PublicExternalArticle } from './http/serializer.js';
export { IngestService } from './ingest/ingest-service.js';

/** Los secretos de proveedores se leen solo aquí, en el servidor, por nombre de variable. */
export function readSecret(envName: string): string | undefined {
  if (!/^[A-Z][A-Z0-9_]{2,60}$/.test(envName)) return undefined;
  const value = process.env[envName];
  return value && value.trim() ? value.trim() : undefined;
}

export interface NewsIngestOverrides {
  /** Para pruebas: fetch, reloj y esperas falsos. */
  fetcher?: Partial<PoliteFetcherOptions>;
  secret?: (envName: string) => string | undefined;
}

/**
 * Una sola instancia por proceso: el cliente cortés guarda el espaciado por host y la caché de
 * robots.txt, así que la API (consulta manual) y el worker deben compartirla.
 */
export function createNewsIngest(config: Config, db: Db, clock: Clock, o: NewsIngestOverrides = {}): IngestService {
  const http = new PoliteFetcher({
    userAgent: config.NEWS_USER_AGENT,
    blockedHosts: config.NEWS_BLOCKED_HOSTS,
    ...o.fetcher,
  });
  return new IngestService({
    db,
    adapters: defaultAdapters(),
    http,
    secret: o.secret ?? readSecret,
    blockedHosts: config.NEWS_BLOCKED_HOSTS,
    commercialMode: config.APP_COMMERCIAL_MODE,
    now: () => clock.now(),
  });
}

export interface ExternalPage {
  items: PublicExternalArticle[];
  nextCursor: string | null;
}

/** Lista pública ya serializada; la usan /external-news, /home y la ficha del equipo. */
export async function listExternalNews(
  db: Queryable,
  q: { teamSlug?: string | null; teamIds?: readonly string[] | null; cursor?: string | null; limit: number; commercialMode: boolean },
): Promise<ExternalPage | 'invalid_cursor'> {
  const cursor = decodeCursor(q.cursor ?? undefined);
  if (cursor === 'invalid') return 'invalid_cursor';
  const articles = new ArticleRepo(db);
  const rows = await articles.listPublic({
    teamSlug: q.teamSlug ?? null,
    teamIds: q.teamIds ?? null,
    cursor,
    limit: q.limit + 1,
    commercialMode: q.commercialMode,
  });
  const page = rows.slice(0, q.limit);
  const teams = await articles.teamsFor(page.map((r) => r.id));
  const last = page.at(-1);
  return {
    items: page.map((r) => toPublicArticle(r, teams.get(r.id) ?? [])),
    nextCursor: rows.length > q.limit && last ? encodeCursor({ publishedAt: last.publishedAt, id: last.id }) : null,
  };
}

/** Variante para listas internas (sin cursor del cliente): nunca devuelve 'invalid_cursor'. */
export async function latestExternalNews(
  db: Queryable,
  q: { teamIds?: readonly string[] | null; limit: number; commercialMode: boolean },
): Promise<PublicExternalArticle[]> {
  const page = await listExternalNews(db, q);
  return page === 'invalid_cursor' ? [] : page.items;
}

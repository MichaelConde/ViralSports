import { readFileSync } from 'node:fs';
import type { Queryable } from '../src/db/db.js';
import { normalizeSearch, slugify } from '../src/lib/text.js';
import type { FetchFn } from '../src/modules/external-news/fetch/polite-fetcher.js';
import { SourceRepo, type SourceInput } from '../src/modules/external-news/repo/source-repo.js';

/** Utilidades de las pruebas de medios externos (ADR-002). Todo el contenido es inventado. */
export const NOW = new Date('2026-12-17T12:00:00Z');

export function fixture(name: string): string {
  return readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
}

type Handler = (init: RequestInit | undefined) => Response | Promise<Response>;

/** fetch falso: responde por URL exacta o por prefijo (`…*`) y registra cada llamada. */
export function fakeFetch(routes: Record<string, Handler>) {
  const calls: { url: string; headers: Record<string, string> }[] = [];
  const fn: FetchFn = async (input, init) => {
    calls.push({ url: input, headers: { ...(init?.headers as Record<string, string>) } });
    const key = Object.keys(routes).find((k) => input === k || (k.endsWith('*') && input.startsWith(k.slice(0, -1))));
    if (!key) return new Response('no encontrado', { status: 404 });
    return routes[key]!(init);
  };
  return { fn, calls };
}

export function baseSource(overrides: Partial<SourceInput> = {}): SourceInput {
  return {
    slug: 'diario-ejemplo',
    name: 'Diario Ejemplo',
    homepageUrl: 'https://diario-ejemplo.test/',
    kind: 'feed',
    endpointUrl: 'https://diario-ejemplo.test/rss.xml',
    adapterConfig: {},
    apiKeyEnv: null,
    language: 'es',
    contentPolicy: 'snippet',
    maxExcerptChars: 120,
    imagePolicy: 'none',
    modificationsAllowed: false,
    commercialUseAllowed: false,
    licenseName: null,
    licenseUrl: null,
    termsUrl: 'https://diario-ejemplo.test/terminos',
    termsReviewedAt: new Date('2026-12-01T00:00:00Z'),
    termsNotes: null,
    attributionTemplate: 'Fuente: {source} · {author}',
    retentionDays: 30,
    minPollIntervalS: 900,
    enabled: true,
    ...overrides,
  };
}

/** Dos equipos ficticios con sus alias, en el esquema principal (`teams` + `team_aliases`). */
export async function seedTeams(db: Queryable): Promise<{ ribera: string; montana: string }> {
  const insert = async (name: string, alias: string) => {
    const { rows } = await db.query<{ id: string }>(
      `INSERT INTO teams (sport_id, name, short_name, slug, search_name) VALUES ('futbol', $1, $2, $3, $4) RETURNING id`,
      [name, alias, slugify(name), normalizeSearch(name)],
    );
    await db.query('INSERT INTO team_aliases (team_id, alias) VALUES ($1, $2)', [rows[0]!.id, alias]);
    return rows[0]!.id;
  };
  return { ribera: await insert('Atlético Ribera', 'Ribera'), montana: await insert('Deportivo Montaña', 'Montaña') };
}

export async function createSource(db: Queryable, overrides: Partial<SourceInput> = {}) {
  return new SourceRepo(db).create(baseSource(overrides));
}

export const rssResponse = () =>
  new Response(fixture('rss-sintetico.xml'), {
    status: 200,
    headers: { 'content-type': 'application/rss+xml', etag: '"v1"', 'last-modified': 'Thu, 17 Dec 2026 10:00:00 GMT' },
  });

export const robotsAllowAll = () => new Response('User-agent: *\nAllow: /\n', { status: 200 });

export const FEED_ROUTES = {
  'https://diario-ejemplo.test/robots.txt': robotsAllowAll,
  'https://diario-ejemplo.test/rss.xml': rssResponse,
};

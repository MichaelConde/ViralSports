import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { AppConfig } from '../src/config.js';
import { openDb, type Db } from '../src/db/db.js';
import { migrate } from '../src/db/migrate.js';
import type { FetchFn } from '../src/modules/external-news/fetch/polite-fetcher.js';
import { SourceRepo, type SourceInput } from '../src/modules/external-news/repo/source-repo.js';

export const NOW = new Date('2026-12-17T12:00:00Z');

export function fixture(name: string): string {
  return readFileSync(fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url)), 'utf8');
}

export async function testDb(): Promise<Db> {
  const db = await openDb('memory://');
  await migrate(db);
  return db;
}

export const testConfig: AppConfig = {
  databaseUrl: 'memory://',
  port: 0,
  jwtSecret: 'secreto-de-pruebas-con-mas-de-treinta-y-dos-caracteres',
  userAgent: 'ViralSportsBot/test (+https://example.invalid/bot)',
  blockedHosts: ['viralsportsnews.net'],
  commercialMode: false,
};

type Handler = (init: RequestInit | undefined) => Response | Promise<Response>;

/** fetch falso: responde por URL exacta o por prefijo y registra cada llamada. */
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

export async function seedTeams(db: Db): Promise<{ ribera: string; montana: string }> {
  const { rows } = await db.query<{ id: string; slug: string }>(
    `INSERT INTO team (slug, name, sport) VALUES
       ('atletico-ribera', 'Atlético Ribera', 'futbol'),
       ('deportivo-montana', 'Deportivo Montaña', 'futbol')
     RETURNING id, slug`,
  );
  const ribera = rows.find((r) => r.slug === 'atletico-ribera')!.id;
  const montana = rows.find((r) => r.slug === 'deportivo-montana')!.id;
  await db.query(`INSERT INTO team_alias (team_id, alias) VALUES ($1, 'Ribera'), ($2, 'Montaña')`, [ribera, montana]);
  return { ribera, montana };
}

export async function createSource(db: Db, overrides: Partial<SourceInput> = {}) {
  return new SourceRepo(db).create(baseSource(overrides));
}

export const rssResponse = () =>
  new Response(fixture('rss-sintetico.xml'), {
    status: 200,
    headers: { 'content-type': 'application/rss+xml', etag: '"v1"', 'last-modified': 'Thu, 17 Dec 2026 10:00:00 GMT' },
  });

export const robotsAllowAll = () => new Response('User-agent: *\nAllow: /\n', { status: 200 });

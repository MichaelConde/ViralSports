import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/db.js';
import type { IngestService } from '../src/modules/external-news/ingest/ingest-service.js';
import { buildApp } from '../src/server.js';
import { NOW, baseSource, createSource, fakeFetch, robotsAllowAll, rssResponse, seedTeams, testConfig, testDb } from './helpers.js';

let db: Db;
let app: FastifyInstance;
let ingest: IngestService;
let clock: Date;
const SECRET_VALUE = 'CLAVE-REAL-QUE-NO-DEBE-SALIR';

beforeEach(async () => {
  db = await testDb();
  clock = new Date(NOW);
  const fake = fakeFetch({
    'https://diario-ejemplo.test/robots.txt': robotsAllowAll,
    'https://diario-ejemplo.test/rss.xml': rssResponse,
    'https://content.guardianapis.com/*': () => new Response('', { status: 401 }),
  });
  ({ app, ingest } = await buildApp({
    db,
    config: testConfig,
    now: () => clock,
    fetcher: { fetchFn: fake.fn, now: () => clock.getTime(), sleep: async () => {} },
    secret: (name) => (name === 'GUARDIAN_API_KEY' ? SECRET_VALUE : undefined),
  }));
});
afterEach(async () => {
  await app.close();
  await db.close();
});

const token = (role: 'user' | 'editor' | 'admin') => `Bearer ${app.jwt.sign({ sub: `u-${role}`, role })}`;
const asAdmin = { authorization: '' };

async function seeded() {
  await seedTeams(db);
  const source = await createSource(db);
  await ingest.pollDue();
  asAdmin.authorization = token('admin');
  return source;
}

describe('lectura pública sin cuenta', () => {
  it('lista noticias con fuente, enlace y atribución obligatorios', async () => {
    await seeded();
    const res = await app.inject({ method: 'GET', url: '/v1/external-news?limit=10' });
    expect(res.statusCode).toBe(200);
    const { items, nextCursor } = res.json();
    expect(items).toHaveLength(2);
    expect(nextCursor).toBeNull();
    for (const item of items) {
      expect(item.originalUrl).toMatch(/^https:\/\/diario-ejemplo\.test\//);
      expect(item.source.name).toBe('Diario Ejemplo');
      expect(item.attribution.text).toMatch(/^Fuente: Diario Ejemplo/);
      expect(item.body).toBeNull();
      expect(item.contentMode).toBe('snippet');
    }
    expect(items[0].attribution.text).toBe('Fuente: Diario Ejemplo · Ana Ruiz');
  });

  it('filtra por equipo y pagina con cursor', async () => {
    await seeded();
    const byTeam = (await app.inject({ method: 'GET', url: '/v1/external-news?team=deportivo-montana' })).json();
    expect(byTeam.items.map((i: any) => i.title)).toEqual(['Deportivo Montaña presenta a su nuevo portero']);

    const first = (await app.inject({ method: 'GET', url: '/v1/external-news?limit=1' })).json();
    expect(first.nextCursor).toBeTruthy();
    const second = (await app.inject({ method: 'GET', url: `/v1/external-news?limit=1&cursor=${first.nextCursor}` })).json();
    expect(second.items[0].id).not.toBe(first.items[0].id);
    expect(second.nextCursor).toBeNull();
  });

  it('id inexistente o mal formado responde 404 en español', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/external-news/no-es-un-uuid' });
    expect(res.statusCode).toBe(404);
    expect(res.json().message).toBe('No encontramos esa noticia.');
  });

  it('la página de créditos lista solo fuentes activas', async () => {
    await seeded();
    await createSource(db, { slug: 'otra', name: 'Otra', enabled: false, termsReviewedAt: null });
    const res = (await app.inject({ method: 'GET', url: '/v1/sources' })).json();
    expect(res.map((s: any) => s.slug)).toEqual(['diario-ejemplo']);
  });
});

describe('permisos de administración (RNF-09)', () => {
  it('sin sesión 401, usuario o editor 403', async () => {
    expect((await app.inject({ method: 'GET', url: '/v1/admin/sources' })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/v1/admin/sources', headers: { authorization: token('user') } })).statusCode).toBe(403);
    expect((await app.inject({ method: 'GET', url: '/v1/admin/sources', headers: { authorization: token('editor') } })).statusCode).toBe(403);
  });
});

describe('alta y activación de fuentes', () => {
  it('no deja activar una fuente sin términos revisados y explica por qué', async () => {
    asAdmin.authorization = token('admin');
    const body = { ...baseSource({ termsUrl: null, termsReviewedAt: null }), termsReviewedAt: null };
    const res = await app.inject({ method: 'POST', url: '/v1/admin/sources', headers: asAdmin, payload: body });
    expect(res.statusCode).toBe(422);
    expect(res.json().problems.join(' ')).toMatch(/términos de uso/);
  });

  it('no deja pedir texto completo sin licencia', async () => {
    const source = await seeded();
    const res = await app.inject({ method: 'PATCH', url: `/v1/admin/sources/${source.id}`, headers: asAdmin, payload: { contentPolicy: 'full_text' } });
    expect(res.statusCode).toBe(422);
    expect(res.json().problems.join(' ')).toMatch(/licencia explícita/);
  });

  it('rechaza campos desconocidos y valores fuera de rango', async () => {
    const source = await seeded();
    const res = await app.inject({ method: 'PATCH', url: `/v1/admin/sources/${source.id}`, headers: asAdmin, payload: { maxExcerptChars: 5000, hack: true } });
    expect(res.statusCode).toBe(400);
  });

  it('bajar la política recorta lo ya guardado al momento', async () => {
    const source = await seeded();
    await app.inject({ method: 'PATCH', url: `/v1/admin/sources/${source.id}`, headers: asAdmin, payload: { contentPolicy: 'link_only' } });
    const { rows } = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM external_article WHERE excerpt IS NOT NULL');
    expect(rows[0]!.n).toBe(0);
    const items = (await app.inject({ method: 'GET', url: '/v1/external-news' })).json().items;
    expect(items.every((i: any) => i.excerpt === null)).toBe(true);
  });

  it('la vista de administración dice si hay clave sin enseñarla (RNF-08)', async () => {
    asAdmin.authorization = token('admin');
    const payload = {
      ...baseSource({ slug: 'guardian', kind: 'guardian', endpointUrl: null, apiKeyEnv: 'GUARDIAN_API_KEY', homepageUrl: 'https://www.theguardian.com/sport' }),
      termsReviewedAt: '2026-12-01T00:00:00Z',
    };
    const created = await app.inject({ method: 'POST', url: '/v1/admin/sources', headers: asAdmin, payload });
    expect(created.statusCode).toBe(201);
    expect(created.json().apiKeyConfigured).toBe(true);
    expect(created.body).not.toContain(SECRET_VALUE);

    const poll = await app.inject({ method: 'POST', url: `/v1/admin/sources/${created.json().id}/poll`, headers: asAdmin });
    expect(poll.json()).toMatchObject({ outcome: 'error', httpStatus: 401 });
    const logs = await app.inject({ method: 'GET', url: `/v1/admin/sources/${created.json().id}/polls`, headers: asAdmin });
    const list = await app.inject({ method: 'GET', url: '/v1/admin/sources', headers: asAdmin });
    for (const body of [poll.body, logs.body, list.body]) expect(body).not.toContain(SECRET_VALUE);
    const dump = await db.query<{ t: string }>('SELECT row_to_json(s)::text AS t FROM news_source s UNION ALL SELECT row_to_json(p)::text FROM news_source_poll p');
    expect(dump.rows.map((r) => r.t).join('')).not.toContain(SECRET_VALUE);
  });
});

describe('retiradas a petición del medio', () => {
  it('retirada total: se desactiva, se borra y desaparece de la app', async () => {
    const source = await seeded();
    const res = await app.inject({ method: 'POST', url: `/v1/admin/sources/${source.id}/takedown`, headers: asAdmin, payload: { reason: 'Solicitud del medio por correo' } });
    expect(res.json()).toMatchObject({ deletedArticles: 2, source: { enabled: false, disabledReason: 'Solicitud del medio por correo' } });
    expect((await app.inject({ method: 'GET', url: '/v1/external-news' })).json().items).toHaveLength(0);
  });

  it('retirada de una pieza: 204 y no vuelve en la siguiente ingesta', async () => {
    await seeded();
    const [item] = (await app.inject({ method: 'GET', url: '/v1/external-news' })).json().items;
    const res = await app.inject({ method: 'POST', url: `/v1/admin/external-news/${item.id}/suppress`, headers: asAdmin, payload: { reason: 'Petición del autor' } });
    expect(res.statusCode).toBe(204);
    clock = new Date(NOW.getTime() + 901_000);
    await ingest.pollDue();
    const ids = (await app.inject({ method: 'GET', url: '/v1/external-news' })).json().items.map((i: any) => i.title);
    expect(ids).not.toContain(item.title);
  });

  it('consultar a mano antes del intervalo devuelve 429 con Retry-After', async () => {
    const source = await seeded();
    const res = await app.inject({ method: 'POST', url: `/v1/admin/sources/${source.id}/poll`, headers: asAdmin });
    expect(res.statusCode).toBe(429);
    expect(Number(res.headers['retry-after'])).toBe(900);
  });
});

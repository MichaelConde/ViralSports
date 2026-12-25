import { afterEach, describe, expect, it } from 'vitest';
import type { Config } from '../../src/config.js';
import { SourceRepo } from '../../src/modules/external-news/repo/source-repo.js';
import { FEED_ROUTES, NOW, baseSource, createSource, fakeFetch, rssResponse, robotsAllowAll, seedTeams } from '../external-news-helpers.js';
import { createTestContext, type TestContext } from '../helpers.js';

const SECRET_VALUE = 'CLAVE-REAL-QUE-NO-DEBE-SALIR';
let t: TestContext;

/** API completa con un fetch falso para los medios; reloj en NOW. */
async function setup(routes: Parameters<typeof fakeFetch>[0] = FEED_ROUTES, overrides: Partial<Config> = {}) {
  const fake = fakeFetch({ ...routes, 'https://content.guardianapis.com/*': () => new Response('', { status: 401 }) });
  t = await createTestContext(overrides, {
    news: { fetcher: { fetchFn: fake.fn }, secret: (name) => (name === 'GUARDIAN_API_KEY' ? SECRET_VALUE : undefined) },
  });
  t.clock.set(NOW);
  return fake;
}
afterEach(async () => {
  await t?.close();
});

async function seeded() {
  const teams = await seedTeams(t.db);
  const source = await createSource(t.db);
  await t.newsIngest.pollDue();
  const admin = await t.factory.user({ admin: true });
  return { source, teams, admin: admin.auth };
}

const get = async (url: string, headers: Record<string, string> = {}) => t.app.inject({ method: 'GET', url, headers });

describe('ingesta: solo lo que permite la licencia', () => {
  it('guarda extracto corto en texto plano, sin cuerpo ni imagen, y etiqueta equipos', async () => {
    await setup();
    const teams = await seedTeams(t.db);
    const source = await createSource(t.db);
    const [poll] = await t.newsIngest.pollDue();
    expect(poll).toMatchObject({ outcome: 'ok', itemsSeen: 4, itemsNew: 2, requestsMade: 2 });
    expect(poll!.message).toContain('fuera_de_retencion=1');
    expect(poll!.message).toContain('dominio_bloqueado=1');

    const { rows } = await t.db.query<Record<string, any>>(
      'SELECT * FROM external_articles WHERE source_id = $1 ORDER BY published_at DESC',
      [source.id],
    );
    expect(rows).toHaveLength(2);
    const ribera = rows[0]!;
    expect(ribera.original_url).toBe('https://diario-ejemplo.test/deportes/ribera-derbi?id=42'); // sin utm_*
    expect(ribera.body).toBeNull();
    expect(ribera.image_url).toBeNull();
    expect([...ribera.excerpt].length).toBeLessThanOrEqual(120);
    expect(ribera.excerpt).not.toMatch(/<|alert/);
    const tags = await t.db.query<{ team_id: string }>('SELECT team_id FROM external_article_teams WHERE article_id = $1', [ribera.id]);
    expect(tags.rows.map((r) => r.team_id)).toEqual([teams.ribera]);
  });

  it('una consulta por intervalo aunque se pida 20 veces, y GET condicional después (RNF-16)', async () => {
    const fake = await setup();
    await createSource(t.db);
    for (let i = 0; i < 21; i++) await t.newsIngest.pollDue();
    expect(fake.calls.filter((c) => c.url.endsWith('rss.xml'))).toHaveLength(1);
    t.clock.advance(901_000);
    await t.newsIngest.pollDue();
    expect(fake.calls.filter((c) => c.url.endsWith('rss.xml'))).toHaveLength(2);
    expect(fake.calls.at(-1)!.headers['if-none-match']).toBe('"v1"');
  });

  it('si el origen cae, conserva lo guardado y espera más (backoff)', async () => {
    let fail = false;
    await setup({
      'https://diario-ejemplo.test/robots.txt': robotsAllowAll,
      'https://diario-ejemplo.test/rss.xml': () => (fail ? new Response('', { status: 503 }) : rssResponse()),
    });
    const source = await createSource(t.db);
    await t.newsIngest.pollDue();
    fail = true;
    t.clock.advance(901_000);
    const [poll] = await t.newsIngest.pollDue();
    expect(poll).toMatchObject({ outcome: 'error', httpStatus: 503 });
    const after = await new SourceRepo(t.db).get(source.id);
    expect(after!.consecutiveFailures).toBe(1);
    expect(after!.nextPollAt!.getTime() - t.clock.now().getTime()).toBe(1_800_000);
    const count = await t.db.query<{ n: number }>('SELECT count(*)::int AS n FROM external_articles');
    expect(count.rows[0]!.n).toBe(2);
  });

  it('en modo comercial salta las fuentes que no lo permiten, sin llamar al origen', async () => {
    const fake = await setup(FEED_ROUTES, { APP_COMMERCIAL_MODE: true });
    await createSource(t.db);
    const [poll] = await t.newsIngest.pollDue();
    expect(poll).toMatchObject({ outcome: 'skipped', requestsMade: 0 });
    expect(fake.calls).toHaveLength(0);
  });

  it('la base rechaza activar una fuente sin términos revisados', async () => {
    await setup();
    await expect(createSource(t.db, { termsReviewedAt: null })).rejects.toThrow(/enabled_requires_terms_review/);
  });

  it('la retención borra lo que caduca', async () => {
    await setup();
    await createSource(t.db, { retentionDays: 1 });
    await t.newsIngest.pollDue();
    t.clock.advance(3 * 86_400_000);
    expect(await t.newsIngest.purgeExpired()).toBe(2);
  });
});

describe('lectura pública sin cuenta (RF-21, RF-22, RF-24)', () => {
  it('lista con fuente, enlace y atribución obligatorios', async () => {
    await setup();
    await seeded();
    const res = await get('/v1/external-news?limit=10');
    expect(res.statusCode).toBe(200);
    const { items, nextCursor } = res.json();
    expect(items).toHaveLength(2);
    expect(nextCursor).toBeNull();
    for (const item of items) {
      expect(item.kind).toBe('external');
      expect(item.originalUrl).toMatch(/^https:\/\/diario-ejemplo\.test\//);
      expect(item.source).toEqual({ slug: 'diario-ejemplo', name: 'Diario Ejemplo', homepageUrl: 'https://diario-ejemplo.test/' });
      expect(item.attribution.text).toMatch(/^Fuente: Diario Ejemplo/);
      expect(item.body).toBeNull();
      expect(item.contentMode).toBe('snippet');
    }
    expect(items[0].attribution.text).toBe('Fuente: Diario Ejemplo · Ana Ruiz');
  });

  it('filtra por equipo y pagina con cursor', async () => {
    await setup();
    await seeded();
    const byTeam = (await get('/v1/external-news?team=deportivo-montana')).json();
    expect(byTeam.items.map((i: any) => i.title)).toEqual(['Deportivo Montaña presenta a su nuevo portero']);
    const first = (await get('/v1/external-news?limit=1')).json();
    expect(first.nextCursor).toBeTruthy();
    const second = (await get(`/v1/external-news?limit=1&cursor=${first.nextCursor}`)).json();
    expect(second.items[0].id).not.toBe(first.items[0].id);
    expect(second.nextCursor).toBeNull();
    expect((await get('/v1/external-news?cursor=basura')).statusCode).toBe(400);
  });

  it('aparece en /home y en la ficha del equipo con el mismo contrato', async () => {
    await setup();
    const { teams } = await seeded();
    const home = (await get(`/v1/home?follow=${teams.ribera}`)).json();
    expect(home.followedExternal.map((a: any) => a.title)).toEqual(['El Atlético Ribera gana el derbi en el último minuto']);
    expect(home.latestExternal.map((a: any) => a.title)).toEqual(['Deportivo Montaña presenta a su nuevo portero']);
    const team = (await get('/v1/teams/atletico-ribera')).json();
    expect(team.external[0]).toMatchObject({ kind: 'external', source: { name: 'Diario Ejemplo' } });
  });

  it('id inexistente o mal formado responde 404', async () => {
    await setup();
    const res = await get('/v1/external-news/no-es-un-uuid');
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('NOT_FOUND');
  });

  it('la página de créditos lista solo fuentes activas', async () => {
    await setup();
    await seeded();
    await createSource(t.db, { slug: 'otra', name: 'Otra', enabled: false, termsReviewedAt: null });
    const res = (await get('/v1/sources')).json();
    expect(res.items.map((s: any) => s.slug)).toEqual(['diario-ejemplo']);
  });
});

describe('permisos (RNF-09)', () => {
  it('administración: sin sesión 401; usuario o editor 403', async () => {
    await setup();
    const { teams } = await seeded();
    const user = await t.factory.user();
    const editor = await t.factory.editor([teams.ribera]);
    expect((await get('/v1/admin/sources')).statusCode).toBe(401);
    expect((await get('/v1/admin/sources', user.auth)).statusCode).toBe(403);
    expect((await get('/v1/admin/sources', editor.auth)).statusCode).toBe(403);
  });

  it('el editor del equipo quita una etiqueta mal puesta; otro editor no puede', async () => {
    await setup();
    const { teams } = await seeded();
    const [item] = (await get('/v1/external-news?team=atletico-ribera')).json().items;
    const other = await t.factory.editor([teams.montana]);
    const url = `/v1/teams/${teams.ribera}/external-news/${item.id}`;
    expect((await t.app.inject({ method: 'DELETE', url, headers: other.auth })).statusCode).toBe(403);
    const editor = await t.factory.editor([teams.ribera]);
    expect((await t.app.inject({ method: 'DELETE', url, headers: editor.auth })).statusCode).toBe(204);
    expect((await get('/v1/external-news?team=atletico-ribera')).json().items).toHaveLength(0);
  });
});

describe('alta y activación de fuentes (RF-20)', () => {
  it('no deja activar una fuente sin términos revisados y explica por qué', async () => {
    await setup();
    const admin = await t.factory.user({ admin: true });
    const payload = { ...baseSource({ termsUrl: null, termsReviewedAt: null }) };
    const res = await t.app.inject({ method: 'POST', url: '/v1/admin/sources', headers: admin.auth, payload });
    expect(res.statusCode).toBe(422);
    expect(res.json().error.code).toBe('NOT_ACTIVATABLE');
    expect(res.json().error.details.problems.join(' ')).toMatch(/términos de uso/);
  });

  it('no deja pedir texto completo sin licencia', async () => {
    await setup();
    const { source, admin } = await seeded();
    const res = await t.app.inject({ method: 'PATCH', url: `/v1/admin/sources/${source.id}`, headers: admin, payload: { contentPolicy: 'full_text' } });
    expect(res.statusCode).toBe(422);
    expect(res.json().error.details.problems.join(' ')).toMatch(/licencia explícita/);
  });

  it('rechaza campos desconocidos y valores fuera de rango', async () => {
    await setup();
    const { source, admin } = await seeded();
    const res = await t.app.inject({ method: 'PATCH', url: `/v1/admin/sources/${source.id}`, headers: admin, payload: { maxExcerptChars: 5000, hack: true } });
    expect(res.statusCode).toBe(400);
  });

  it('bajar la política recorta lo ya guardado al momento y queda auditado', async () => {
    await setup();
    const { source, admin } = await seeded();
    await t.app.inject({ method: 'PATCH', url: `/v1/admin/sources/${source.id}`, headers: admin, payload: { contentPolicy: 'link_only' } });
    const { rows } = await t.db.query<{ n: number }>('SELECT count(*)::int AS n FROM external_articles WHERE excerpt IS NOT NULL');
    expect(rows[0]!.n).toBe(0);
    expect((await get('/v1/external-news')).json().items.every((i: any) => i.excerpt === null)).toBe(true);
    const audit = await t.db.query<{ action: string }>("SELECT action FROM audit_log WHERE target_type = 'news_source'");
    expect(audit.rows.map((r) => r.action)).toContain('news_source.updated');
  });

  it('la vista de administración dice si hay clave sin enseñarla (RNF-08)', async () => {
    await setup();
    const admin = (await t.factory.user({ admin: true })).auth;
    const payload = {
      ...baseSource({ slug: 'guardian', kind: 'guardian', endpointUrl: null, apiKeyEnv: 'GUARDIAN_API_KEY', homepageUrl: 'https://www.theguardian.com/sport' }),
      termsReviewedAt: '2026-12-01T00:00:00Z',
    };
    const created = await t.app.inject({ method: 'POST', url: '/v1/admin/sources', headers: admin, payload });
    expect(created.statusCode).toBe(201);
    expect(created.json().apiKeyConfigured).toBe(true);
    expect(created.body).not.toContain(SECRET_VALUE);

    const poll = await t.app.inject({ method: 'POST', url: `/v1/admin/sources/${created.json().id}/poll`, headers: admin });
    expect(poll.json()).toMatchObject({ outcome: 'error', httpStatus: 401 });
    const logs = await get(`/v1/admin/sources/${created.json().id}/polls`, admin);
    const list = await get('/v1/admin/sources', admin);
    for (const body of [poll.body, logs.body, list.body]) expect(body).not.toContain(SECRET_VALUE);
    const dump = await t.db.query<{ t: string }>(
      'SELECT row_to_json(s)::text AS t FROM news_sources s UNION ALL SELECT row_to_json(p)::text FROM news_source_polls p',
    );
    expect(dump.rows.map((r) => r.t).join('')).not.toContain(SECRET_VALUE);
  });

  it('alias de equipo: la administración los sustituye y el etiquetado los usa', async () => {
    await setup();
    const { teams, admin } = await seeded();
    const res = await t.app.inject({ method: 'PUT', url: `/v1/admin/teams/${teams.montana}/aliases`, headers: admin, payload: { aliases: ['Montaña', 'Los de la sierra'] } });
    expect(res.json()).toEqual({ aliases: ['Montaña', 'Los de la sierra'] });
    const { rows } = await t.db.query<{ alias: string }>('SELECT alias FROM team_aliases WHERE team_id = $1 ORDER BY alias', [teams.montana]);
    expect(rows.map((r) => r.alias)).toEqual(['Los de la sierra', 'Montaña']);
  });
});

describe('retiradas a petición del medio (RF-23)', () => {
  it('retirada total: se desactiva, se borra y desaparece de la app', async () => {
    await setup();
    const { source, admin } = await seeded();
    const res = await t.app.inject({
      method: 'POST',
      url: `/v1/admin/sources/${source.id}/takedown`,
      headers: admin,
      payload: { reason: 'Solicitud del medio por correo' },
    });
    expect(res.json()).toMatchObject({ deletedArticles: 2, source: { enabled: false, disabledReason: 'Solicitud del medio por correo' } });
    expect((await get('/v1/external-news')).json().items).toHaveLength(0);
    expect((await get('/v1/sources')).json().items).toHaveLength(0);
  });

  it('retirada de una pieza: 204 y no vuelve en la siguiente ingesta', async () => {
    await setup();
    const { admin } = await seeded();
    const [item] = (await get('/v1/external-news')).json().items;
    const res = await t.app.inject({
      method: 'POST',
      url: `/v1/admin/external-news/${item.id}/suppress`,
      headers: admin,
      payload: { reason: 'Petición del autor' },
    });
    expect(res.statusCode).toBe(204);
    t.clock.advance(901_000);
    const [poll] = await t.newsIngest.pollDue();
    expect(poll!.message).toContain('retirada=1');
    const titles = (await get('/v1/external-news')).json().items.map((i: any) => i.title);
    expect(titles).not.toContain(item.title);
  });

  it('consultar a mano antes del intervalo devuelve 429 con Retry-After', async () => {
    await setup();
    const { source, admin } = await seeded();
    const res = await t.app.inject({ method: 'POST', url: `/v1/admin/sources/${source.id}/poll`, headers: admin });
    expect(res.statusCode).toBe(429);
    expect(Number(res.headers['retry-after'])).toBe(900);
  });
});

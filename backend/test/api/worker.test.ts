import { readFileSync } from 'node:fs';
import { Writable } from 'node:stream';
import pino from 'pino';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { LOG_REDACT } from '../../src/app.js';
import { createNewsIngest } from '../../src/modules/external-news/index.js';
import { FootballDataClient, type FetchFn } from '../../src/provider/football-data/client.js';
import { DbQuota, QuotaExceededError } from '../../src/provider/quota.js';
import { Worker } from '../../src/worker/worker.js';
import { createTestContext, type TestContext } from '../helpers.js';

const SECRET = 'token-super-secreto-1234567890';
const matchesFixture = readFileSync(new URL('../fixtures/football-data-matches.json', import.meta.url), 'utf8');
const standingsFixture = readFileSync(new URL('../fixtures/football-data-standings.json', import.meta.url), 'utf8');
const rssFixture = readFileSync(new URL('../fixtures/feed-rss.xml', import.meta.url), 'utf8');

/** Proveedor falso que cuenta llamadas salientes (RNF-05). */
function fakeProvider() {
  const state = { calls: [] as { url: string; token: string | null }[], fail: false };
  const fetchFn: FetchFn = async (url, init) => {
    state.calls.push({ url, token: (init.headers as Record<string, string>)['X-Auth-Token'] ?? null });
    if (state.fail) return new Response('{"message":"caído"}', { status: 503 });
    if (url.includes('/standings')) return new Response(standingsFixture, { status: 200 });
    return new Response(matchesFixture, { status: 200, headers: { 'x-requests-available-minute': '9' } });
  };
  return { state, fetchFn };
}

describe('worker: cupo, frescura, fallos y secretos', () => {
  let t: TestContext;
  let provider: ReturnType<typeof fakeProvider>;
  let logs: string;
  let worker: Worker;
  let feedCalls: string[];

  beforeAll(async () => {
    t = await createTestContext();
    await t.factory.competition('LaLiga (prueba)', 'PD');
  });
  afterAll(() => t.close());

  beforeEach(async () => {
    provider = fakeProvider();
    logs = '';
    feedCalls = [];
    const sink = new Writable({
      write(chunk, _enc, cb) {
        logs += chunk.toString();
        cb();
      },
    });
    const log = pino({ level: 'debug', redact: LOG_REDACT }, sink);
    worker = new Worker({
      db: t.db,
      clock: t.clock,
      log,
      football: new FootballDataClient('https://api.football-data.example/v4', SECRET, new DbQuota(t.db, 'football-data', 10), t.clock, provider.fetchFn),
      news: createNewsIngest(t.config, t.db, t.clock, {
        secret: () => undefined,
        fetcher: {
          sleep: async () => {},
          fetchFn: async (url) => {
            feedCalls.push(url);
            if (url.endsWith('/robots.txt')) return new Response('', { status: 404 });
            return new Response(rssFixture, { status: 200, headers: { etag: '"v1"' } });
          },
        },
      }),
      newsPerTick: 3,
      maintenancePerTick: 0, // se prueban aparte
    });
    t.clock.set('2026-12-17T18:40:00Z');
  });

  it('sin partidos en juego no llama al proveedor', async () => {
    const report = await worker.tick();
    expect(report.liveCall).toBe('skipped');
    expect(provider.state.calls).toHaveLength(0);
  });

  it('la tarea de calendario crea partidos y equipos; luego el vivo los actualiza con UNA llamada', async () => {
    const maintenance = new Worker({ ...(worker as any).o, maintenancePerTick: 2 });
    const r = await maintenance.tick();
    expect(r.maintenance).toEqual(['fixtures', 'standings:PD']);
    const { rows } = await t.db.query<{ n: number }>("SELECT count(*)::int AS n FROM matches WHERE provider = 'football-data'");
    expect(rows[0]!.n).toBe(3);
    const team = await t.app.inject({ method: 'GET', url: '/v1/teams?q=ribera' });
    expect(team.json().items[0]).toMatchObject({ name: 'Club Atlético Ribera', hasLiveSource: true });
    const page = await t.app.inject({ method: 'GET', url: `/v1/teams/${team.json().items[0].id}` });
    expect(page.json().standings[0]).toMatchObject({ position: 1, points: 36, source: 'provider' });

    provider.state.calls = [];
    const live = await worker.tick();
    expect(live.liveCall).toBe('ok');
    expect(provider.state.calls).toHaveLength(1);
    expect(provider.state.calls[0]!.url).toContain('competitions=PD');
    // La clave viaja en cabecera, nunca en la URL.
    expect(provider.state.calls[0]!.url).not.toContain(SECRET);
    expect(provider.state.calls[0]!.token).toBe(SECRET);

    const board = await t.app.inject({ method: 'GET', url: '/v1/matches?from=2026-12-17T00:00:00Z&to=2026-12-18T00:00:00Z' });
    const live1 = board.json().items.find((m: { team1: { name: string } }) => m.team1.name === 'Club Atlético Ribera');
    expect(live1).toMatchObject({ status: 'live', score1: 2, score2: 1, source: 'provider', stale: false, detail: { minute: 67 } });
  });

  it('si el proveedor cae: se conserva el último snapshot marcado como viejo (RNF-04) y la clave no sale en logs (RNF-08)', async () => {
    provider.state.fail = true;
    const report = await worker.tick();
    expect(report.liveCall).toBe('failed');

    const board = await t.app.inject({ method: 'GET', url: '/v1/matches?from=2026-12-17T00:00:00Z&to=2026-12-18T00:00:00Z' });
    const live1 = board.json().items.find((m: { status: string; score1: number }) => m.status === 'live' && m.score1 === 2);
    expect(live1).toMatchObject({ score1: 2, score2: 1, stale: true });

    expect(logs).toContain('fallo del proveedor');
    expect(logs).not.toContain(SECRET);

    provider.state.fail = false;
    await worker.tick();
    const again = await t.app.inject({ method: 'GET', url: `/v1/matches/${live1.id}` });
    expect(again.json().stale).toBe(false);
  });

  it('una corrección manual no la pisa el proveedor', async () => {
    const { rows } = await t.db.query<{ id: string }>("SELECT id FROM matches WHERE provider_ref = '900001'");
    await t.db.query(
      "UPDATE matches SET override_active = true, source = 'editor', score1 = 9, score2 = 9 WHERE id = $1",
      [rows[0]!.id],
    );
    await worker.tick();
    const res = await t.app.inject({ method: 'GET', url: `/v1/matches/${rows[0]!.id}` });
    expect(res.json()).toMatchObject({ score1: 9, score2: 9, manualOverride: true });
    const { rows: ps } = await t.db.query<{ provider_state: { score1: number } }>('SELECT provider_state FROM matches WHERE id = $1', [rows[0]!.id]);
    expect(ps[0]!.provider_state.score1).toBe(2); // el dato del proveedor se guarda aparte
  });

  it('el cupo es un tope duro: nunca más de 10 llamadas por minuto (RNF-05)', async () => {
    const quota = new DbQuota(t.db, 'football-data', 10);
    t.clock.advance(5 * 60_000);
    let accepted = 0;
    let rejected = 0;
    for (let i = 0; i < 15; i++) {
      try {
        await quota.reserve('/matches', t.clock.now());
        accepted++;
      } catch (e) {
        expect(e).toBeInstanceOf(QuotaExceededError);
        rejected++;
      }
    }
    expect([accepted, rejected]).toEqual([10, 5]);
    t.clock.advance(61_000);
    await expect(quota.reserve('/matches', t.clock.now())).resolves.toBeGreaterThan(0);
  });

  it('las lecturas de la app no generan llamadas al proveedor (RNF-05)', async () => {
    provider.state.calls = [];
    for (let i = 0; i < 50; i++) await t.app.inject({ method: 'GET', url: '/v1/matches?from=2026-12-17T00:00:00Z&to=2026-12-18T00:00:00Z' });
    expect(provider.state.calls).toHaveLength(0);
  });

  it('medios externos: guarda según la política de la fuente y etiqueta equipos', async () => {
    const admin = await t.factory.user({ admin: true, name: 'AdminFeeds' });
    const created = await t.app.inject({
      method: 'POST',
      url: '/v1/admin/sources',
      headers: admin.auth,
      payload: {
        slug: 'diario-deportivo-ejemplo',
        name: 'Diario Deportivo de Ejemplo',
        homepageUrl: 'https://medio.example/',
        kind: 'feed',
        endpointUrl: 'https://medio.example/rss.xml',
        contentPolicy: 'snippet',
        maxExcerptChars: 140,
        termsUrl: 'https://medio.example/terminos',
        termsReviewedAt: '2026-12-01T00:00:00Z',
        termsNotes: 'Feed RSS público ofrecido por el medio para sindicación; titular, extracto y enlace.',
        enabled: true,
      },
    });
    expect(created.statusCode).toBe(201);

    const report = await worker.tick();
    expect(report.feeds).toEqual([{ id: created.json().id, status: 'ok', inserted: 2 }]);
    expect(feedCalls).toEqual(['https://medio.example/robots.txt', 'https://medio.example/rss.xml']);

    const list = await t.app.inject({ method: 'GET', url: '/v1/external-news' });
    const [first] = list.json().items;
    expect(first).toMatchObject({
      kind: 'external',
      contentMode: 'snippet',
      title: 'El Atlético Ribera remonta en el descuento',
      originalUrl: 'https://medio.example/futbol/ribera-remonta',
      author: 'Ana Redactora',
      imageUrl: null,
      source: { slug: 'diario-deportivo-ejemplo', name: 'Diario Deportivo de Ejemplo', homepageUrl: 'https://medio.example/' },
      attribution: { text: 'Fuente: Diario Deportivo de Ejemplo' },
    });
    expect(first.excerpt.length).toBeLessThanOrEqual(140);
    const full = await t.app.inject({ method: 'GET', url: `/v1/external-news/${first.id}` });
    expect(full.json().body).toBeNull(); // sin licencia de texto completo no hay cuerpo

    // Etiquetado automático: aparece en la ficha del equipo con su fuente.
    const team = await t.app.inject({ method: 'GET', url: '/v1/teams?q=atletico ribera' });
    const page = await t.app.inject({ method: 'GET', url: `/v1/teams/${team.json().items[0].id}` });
    expect(page.json().external[0].source.name).toBe('Diario Deportivo de Ejemplo');

    // Si la fuente pasa a "solo enlace", deja de mostrarse el extracto ya guardado.
    await t.app.inject({
      method: 'PATCH',
      url: `/v1/admin/sources/${created.json().id}`,
      headers: admin.auth,
      payload: { contentPolicy: 'link_only' },
    });
    const after = await t.app.inject({ method: 'GET', url: `/v1/external-news/${first.id}` });
    expect(after.json().excerpt).toBeNull();

    // Antes de que venza su intervalo no se vuelve a pedir.
    feedCalls = [];
    await worker.tick();
    expect(feedCalls).toHaveLength(0);
  });
});

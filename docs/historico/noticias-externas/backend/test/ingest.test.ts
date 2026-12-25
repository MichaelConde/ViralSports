import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/db.js';
import { buildIngest } from '../src/server.js';
import { SourceRepo } from '../src/modules/external-news/repo/source-repo.js';
import { NOW, createSource, fakeFetch, robotsAllowAll, rssResponse, seedTeams, testConfig, testDb } from './helpers.js';

let db: Db;
let clock: Date;

beforeEach(async () => {
  db = await testDb();
  clock = new Date(NOW);
});
afterEach(async () => {
  await db.close();
});

function ingestWith(routes: Parameters<typeof fakeFetch>[0], config = testConfig) {
  const fake = fakeFetch(routes);
  const ingest = buildIngest({
    db,
    config,
    now: () => clock,
    fetcher: { fetchFn: fake.fn, now: () => clock.getTime(), sleep: async () => {} },
    secret: () => undefined,
  });
  return { ingest, calls: fake.calls };
}

const FEED_ROUTES = { 'https://diario-ejemplo.test/robots.txt': robotsAllowAll, 'https://diario-ejemplo.test/rss.xml': rssResponse };

describe('ingesta de un feed en modo extracto', () => {
  it('guarda solo lo que permite la licencia y etiqueta equipos', async () => {
    const teams = await seedTeams(db);
    const source = await createSource(db);
    const { ingest } = ingestWith(FEED_ROUTES);

    const [poll] = await ingest.pollDue();
    expect(poll).toMatchObject({ outcome: 'ok', itemsSeen: 4, itemsNew: 2, requestsMade: 2 });
    expect(poll!.message).toContain('fuera_de_retencion=1');
    expect(poll!.message).toContain('dominio_bloqueado=1');

    const { rows } = await db.query<Record<string, any>>('SELECT * FROM external_article WHERE source_id = $1 ORDER BY published_at DESC', [source.id]);
    expect(rows).toHaveLength(2);
    const ribera = rows[0]!;
    expect(ribera.original_url).toBe('https://diario-ejemplo.test/deportes/ribera-derbi?id=42');
    expect(ribera.body).toBeNull();
    expect(ribera.image_url).toBeNull();
    expect([...ribera.excerpt].length).toBeLessThanOrEqual(120);
    expect(ribera.excerpt).not.toMatch(/<|alert/);
    expect(ribera.author).toBe('Ana Ruiz');

    const tags = await db.query<{ team_id: string }>('SELECT team_id FROM external_article_team WHERE article_id = $1', [ribera.id]);
    expect(tags.rows.map((r) => r.team_id)).toEqual([teams.ribera]);
  });

  it('respeta el intervalo: una sola consulta aunque se llame muchas veces (cupo)', async () => {
    await createSource(db);
    const { ingest, calls } = ingestWith(FEED_ROUTES);
    await ingest.pollDue();
    for (let i = 0; i < 20; i++) await ingest.pollDue();
    expect(calls.filter((c) => c.url.endsWith('rss.xml'))).toHaveLength(1);

    clock = new Date(NOW.getTime() + 901_000);
    await ingest.pollDue();
    expect(calls.filter((c) => c.url.endsWith('rss.xml'))).toHaveLength(2);
    expect(calls.at(-1)!.headers['if-none-match']).toBe('"v1"');
  });

  it('una pieza retirada no vuelve a entrar', async () => {
    const source = await createSource(db);
    const { ingest } = ingestWith(FEED_ROUTES);
    await ingest.pollDue();
    const { rows } = await db.query<{ id: string }>("SELECT id FROM external_article WHERE external_id = 'de-0001'");
    await db.query(
      `WITH gone AS (DELETE FROM external_article WHERE id = $1 RETURNING source_id, external_id, original_url)
       INSERT INTO external_article_suppressed (source_id, external_id, original_url, reason) SELECT source_id, external_id, original_url, 'petición del medio' FROM gone`,
      [rows[0]!.id],
    );
    clock = new Date(NOW.getTime() + 901_000);
    const [poll] = await ingest.pollDue();
    expect(poll!.message).toContain('retirada=1');
    const again = await db.query("SELECT 1 FROM external_article WHERE source_id = $1 AND external_id = 'de-0001'", [source.id]);
    expect(again.rows).toHaveLength(0);
  });

  it('si el origen falla, conserva lo guardado y espera más (backoff)', async () => {
    const source = await createSource(db);
    let fail = false;
    const { ingest } = ingestWith({
      'https://diario-ejemplo.test/robots.txt': robotsAllowAll,
      'https://diario-ejemplo.test/rss.xml': () => (fail ? new Response('', { status: 503 }) : rssResponse()),
    });
    await ingest.pollDue();
    fail = true;
    clock = new Date(NOW.getTime() + 901_000);
    const [poll] = await ingest.pollDue();
    expect(poll).toMatchObject({ outcome: 'error', httpStatus: 503 });

    const after = await new SourceRepo(db).get(source.id);
    expect(after!.consecutiveFailures).toBe(1);
    expect(after!.nextPollAt!.getTime() - clock.getTime()).toBe(1800_000);
    const count = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM external_article');
    expect(count.rows[0]!.n).toBe(2);
  });

  it('en modo comercial salta las fuentes que no lo permiten, sin llamar al origen', async () => {
    await createSource(db);
    const { ingest, calls } = ingestWith(FEED_ROUTES, { ...testConfig, commercialMode: true });
    const [poll] = await ingest.pollDue();
    expect(poll).toMatchObject({ outcome: 'skipped', requestsMade: 0 });
    expect(calls).toHaveLength(0);
  });

  it('la base rechaza activar una fuente sin términos revisados', async () => {
    await expect(createSource(db, { termsReviewedAt: null })).rejects.toThrow(/enabled_requires_terms_review/);
  });

  it('la retención borra lo que caduca', async () => {
    await createSource(db, { retentionDays: 1 });
    const { ingest } = ingestWith(FEED_ROUTES);
    await ingest.pollDue();
    clock = new Date(NOW.getTime() + 3 * 86_400_000);
    expect(await ingest.purgeExpired()).toBe(2);
  });
});

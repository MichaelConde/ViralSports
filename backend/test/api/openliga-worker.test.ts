import pino from 'pino';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { OpenLigaClient } from '../../src/provider/openligadb/client.js';
import { DbQuota } from '../../src/provider/quota.js';
import { Worker } from '../../src/worker/worker.js';
import { createTestContext, type TestContext } from '../helpers.js';
import { rawMatch } from '../openliga-fixture.js';

const KICKOFF = '2026-12-26T15:00:00Z';

describe('worker con OpenLigaDB', () => {
  let t: TestContext;
  let worker: Worker;
  let calls: string[] = [];
  let down = false;
  let changed = 'a';
  let match = rawMatch({ matchDateTimeUTC: KICKOFF });
  let catalogId: string;

  beforeAll(async () => {
    t = await createTestContext();
    t.clock.set('2026-12-26T12:00:00Z');
    catalogId = await t.factory.team('Faro'); // ya está en el catálogo, sin proveedor
    await t.db.query(
      "INSERT INTO competitions (sport_id, name, slug, provider, provider_code) VALUES ('futbol', 'Liga del Mar', 'liga-del-mar', 'openligadb', 'mar')",
    );
    const client = new OpenLigaClient('https://ol.example', 'BotDePrueba/1', new DbQuota(t.db, 'openligadb', 20), t.clock, async (url) => {
      const path = new URL(url).pathname;
      calls.push(path);
      if (down) return new Response('', { status: 503 });
      if (path.startsWith('/getlastchangedate')) return Response.json(changed);
      if (path.startsWith('/getbltable')) {
        const row = { points: 30, goals: 20, opponentGoals: 9, matches: 14, won: 9, draw: 3, lost: 2 };
        return Response.json([{ teamInfoId: 11, teamName: 'FC Faro', shortName: 'Faro', ...row }]);
      }
      return Response.json([match]);
    });
    worker = new Worker({ db: t.db, clock: t.clock, log: pino({ level: 'silent' }), football: null, openLiga: client, news: t.newsIngest, newsPerTick: 0 });
  });
  afterAll(() => t.close());

  const view = async () => {
    const { rows } = await t.db.query<{ id: string }>("SELECT id FROM matches WHERE provider = 'openligadb'");
    expect(rows).toHaveLength(1);
    return (await t.app.inject({ method: 'GET', url: `/v1/matches/${rows[0]!.id}` })).json();
  };

  it('carga la temporada, reutiliza el equipo del catálogo y dice de dónde sale el dato', async () => {
    const report = await worker.tick();
    expect(report.openLiga).toEqual({ live: 'skipped', maintenance: ['openligadb:season:mar', 'openligadb:table:mar'] });
    expect(calls).toEqual(['/getmatchdata/mar/2026', '/getbltable/mar/2026']);
    const m = await view();
    expect(m).toMatchObject({
      status: 'scheduled',
      team1: { id: catalogId, name: 'Faro', logoPath: null },
      dataSource: { id: 'openligadb', url: 'https://www.openligadb.de', licenseName: 'ODbL 1.0' },
    });
    const team = (await t.app.inject({ method: 'GET', url: `/v1/teams/${catalogId}` })).json();
    expect(team.standings[0]).toMatchObject({ position: 1, points: 30 });
    expect((await t.app.inject({ method: 'GET', url: '/v1/sources' })).json().dataSources).toMatchObject([{ id: 'openligadb' }]);
    // Sin nada en directo ni equipos seguidos, el inicio enseña lo siguiente.
    expect((await t.app.inject({ method: 'GET', url: '/v1/home' })).json().matches).toMatchObject([{ status: 'scheduled' }]);
  });

  it('en directo pregunta si hay cambios y solo entonces baja la jornada', async () => {
    calls = [];
    t.clock.set('2026-12-26T15:20:00Z');
    expect((await worker.tick()).openLiga!.live).toBe('ok');
    expect(calls).toEqual(['/getlastchangedate/mar/2026/18', '/getmatchdata/mar/2026/18']);
    expect(await view()).toMatchObject({ status: 'live', score1: 0, score2: 0 });

    calls = [];
    t.clock.advance(60_000);
    await worker.tick();
    expect(calls).toEqual(['/getlastchangedate/mar/2026/18']);

    changed = 'b';
    match = rawMatch({ matchDateTimeUTC: KICKOFF, goals: [{ scoreTeam1: 1, scoreTeam2: 0, matchMinute: 21, goalGetterName: 'C. Punta' }] });
    t.clock.advance(60_000);
    await worker.tick();
    expect(await view()).toMatchObject({ status: 'live', score1: 1, score2: 0, stale: false, detail: { goals: [{ scorer: 'C. Punta', side: 1 }] } });
  });

  it('si se cae, conserva el marcador marcado como viejo y espera antes de insistir', async () => {
    down = true;
    calls = [];
    t.clock.advance(60_000);
    expect((await worker.tick()).openLiga!.live).toBe('failed');
    expect(await view()).toMatchObject({ status: 'live', score1: 1, stale: true });
    t.clock.advance(30_000);
    await worker.tick();
    expect(calls).toHaveLength(1);
  });

  it('al cerrarse el partido queda terminado y deja de consultarse', async () => {
    down = false;
    changed = 'c';
    match = rawMatch({
      matchDateTimeUTC: KICKOFF,
      matchIsFinished: true,
      matchResults: [{ resultTypeKind: 'After90Minutes', pointsTeam1: 2, pointsTeam2: 1 }],
    });
    t.clock.set('2026-12-26T17:00:00Z');
    await worker.tick();
    expect(await view()).toMatchObject({ status: 'finished', score1: 2, score2: 1, stale: false });
    calls = [];
    t.clock.advance(60_000);
    expect((await worker.tick()).openLiga!.live).toBe('skipped');
    expect(calls).toEqual([]);
  });
});

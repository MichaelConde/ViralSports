import pino from 'pino';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FootballDataClient } from '../../src/provider/football-data/client.js';
import { OpenLigaClient } from '../../src/provider/openligadb/client.js';
import { DbQuota } from '../../src/provider/quota.js';
import { Worker } from '../../src/worker/worker.js';
import { createTestContext, type TestContext } from '../helpers.js';
import { rawMatch } from '../openliga-fixture.js';

const fdTeam = (id: number, name: string) => ({ id, name, shortName: name, tla: null });
const fdMatch = (id: number, utcDate: string, home: object, away: object, score: [number, number] | null) => ({
  id,
  utcDate,
  status: score ? 'FINISHED' : 'TIMED',
  competition: { id: 1, code: 'FL1', name: 'Liga B' },
  homeTeam: home,
  awayTeam: away,
  score: { duration: 'REGULAR', fullTime: { home: score?.[0] ?? null, away: score?.[1] ?? null }, halfTime: { home: null, away: null } },
});

/** Los mismos clubes en dos ligas, cada una de un proveedor (la liga nacional y la copa europea). */
describe('worker con dos proveedores a la vez', () => {
  let t: TestContext;
  let worker: Worker;
  let catalogId: string;
  const fdCalls: string[] = [];

  beforeAll(async () => {
    t = await createTestContext();
    t.clock.set('2026-12-25T12:00:00Z');
    catalogId = await t.factory.team('Puerto Azul');
    await t.db.query("INSERT INTO team_provider_refs (provider, provider_ref, team_id) VALUES ('openligadb', '22', $1), ('football-data', '702', $1)", [catalogId]);
    await t.factory.competition('Liga B', 'FL1');
    await t.db.query(
      "INSERT INTO competitions (sport_id, name, slug, provider, provider_code) VALUES ('futbol', 'Copa', 'copa', 'openligadb', 'copa')",
    );
    const faro = fdTeam(701, 'Faro');
    const azul = fdTeam(702, 'Racing de Puerto Azul'); // otro nombre: solo lo une el número del catálogo
    const sinHora = { ...fdMatch(3, '2027-01-17T00:00:00Z', faro, azul, null), status: 'SCHEDULED' };
    const football = new FootballDataClient('https://fd.example/v4', 'token-de-prueba', new DbQuota(t.db, 'football-data', 10), t.clock, async (url) => {
      const u = new URL(url);
      fdCalls.push(u.pathname);
      if (u.pathname.endsWith('/standings')) return new Response('', { status: 404 });
      if (u.pathname === '/v4/matches') return Response.json({ matches: [] }); // parón: nada en los próximos 7 días
      return Response.json({ matches: [fdMatch(1, '2026-12-13T19:45:00Z', faro, azul, [2, 1]), fdMatch(2, '2027-01-02T16:00:00Z', azul, faro, null), sinHora] });
    });
    const openLiga = new OpenLigaClient('https://ol.example', 'BotDePrueba/1', new DbQuota(t.db, 'openligadb', 20), t.clock, async (url) =>
      new URL(url).pathname.startsWith('/getbltable') ? Response.json([]) : Response.json([rawMatch({ matchDateTimeUTC: '2027-01-20T20:00:00Z' })]),
    );
    worker = new Worker({ db: t.db, clock: t.clock, log: pino({ level: 'silent' }), football, openLiga, news: null, newsPerTick: 0, maintenancePerTick: 5 });
    await worker.tick();
  });
  afterAll(() => t.close());

  it('cada club existe una sola vez, lo haya creado quien lo haya creado', async () => {
    const { rows } = await t.db.query<{ name: string }>('SELECT name FROM teams ORDER BY name');
    expect(rows.map((r) => r.name)).toEqual(['Faro', 'Puerto Azul']);
    const { rows: matches } = await t.db.query<{ provider: string }>(
      'SELECT provider FROM matches WHERE team1_id = $1 OR team2_id = $1 ORDER BY kickoff_at',
      [catalogId],
    );
    const sources = matches.map((m) => m.provider);
    expect(sources).toEqual(['football-data', 'football-data', 'openligadb']);
  });

  it('en un parón la temporada completa da el último resultado y el próximo partido, y se pide una vez al día', async () => {
    expect(fdCalls).toContain('/v4/competitions/FL1/matches');
    const page = (await t.app.inject({ method: 'GET', url: `/v1/teams/${catalogId}` })).json();
    expect(JSON.stringify(page)).toContain('2026-12-13T19:45:00.000Z');
    expect(JSON.stringify(page)).toContain('2027-01-02T16:00:00.000Z');
    expect(JSON.stringify(page)).not.toContain('2027-01-17'); // hora sin fijar: no se inventa
    fdCalls.length = 0;
    t.clock.advance(60 * 60_000);
    await worker.tick();
    expect(fdCalls).toEqual([]);
  });
});

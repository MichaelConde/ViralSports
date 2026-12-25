import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestContext, type TestContext } from '../helpers.js';

/** Lee eventos SSE de un fetch real (inject no sirve para respuestas que no terminan). */
async function openStream(url: string) {
  const controller = new AbortController();
  const res = await fetch(url, { signal: controller.signal });
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const next = async (timeoutMs = 3_000): Promise<{ event: string; data: any }> => {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const sep = buffer.indexOf('\n\n');
      if (sep !== -1) {
        const block = buffer.slice(0, sep);
        buffer = buffer.slice(sep + 2);
        const event = /^event: (.+)$/m.exec(block)?.[1];
        const data = /^data: (.+)$/m.exec(block)?.[1];
        if (event && data) return { event, data: JSON.parse(data) };
        continue; // retry:, comentarios de latido
      }
      if (Date.now() > deadline) throw new Error('sin evento SSE a tiempo');
      const { value, done } = await reader.read();
      if (done) throw new Error('stream cerrado');
      buffer += decoder.decode(value, { stream: true });
    }
  };
  return { res, next, close: () => controller.abort() };
}

describe('partidos: tablero, corrección manual y directo por SSE', () => {
  let t: TestContext;
  let base: string;
  let teamA: string;
  let teamB: string;
  let teamC: string;
  let editorA: Awaited<ReturnType<TestContext['factory']['editor']>>;
  let editorC: Awaited<ReturnType<TestContext['factory']['editor']>>;

  beforeAll(async () => {
    t = await createTestContext();
    await t.app.listen({ port: 0, host: '127.0.0.1' });
    base = `http://127.0.0.1:${(t.app.server.address() as AddressInfo).port}`;
    teamA = await t.factory.team('Atlético Ribera');
    teamB = await t.factory.team('Montaña CF');
    teamC = await t.factory.team('Costa Brava');
    editorA = await t.factory.editor([teamA], 'EditoraA');
    editorC = await t.factory.editor([teamC], 'EditorC');
  });
  afterAll(() => t.close());

  it('el editor crea un partido manual y el tablero del día lo muestra (RF-07)', async () => {
    const created = await t.app.inject({
      method: 'POST',
      url: '/v1/matches',
      headers: editorA.auth,
      payload: { team1Id: teamA, team2Id: teamB, homeSide: 1, kickoffAt: '2026-12-17T19:00:00Z' },
    });
    expect(created.statusCode).toBe(201);
    const denied = await t.app.inject({
      method: 'POST',
      url: '/v1/matches',
      headers: editorC.auth,
      payload: { team1Id: teamA, team2Id: teamB, kickoffAt: '2026-12-17T19:00:00Z' },
    });
    expect(denied.statusCode).toBe(403);

    const board = await t.app.inject({ method: 'GET', url: '/v1/matches?from=2026-12-16T23:00:00Z&to=2026-12-17T23:00:00Z' });
    expect(board.json().items).toHaveLength(1);
    expect(board.json().items[0]).toMatchObject({ status: 'scheduled', source: 'editor', team1: { id: teamA }, stale: false });
  });

  it('con el partido abierto, un cambio guardado llega por SSE en menos de 2 s (RF-09, RNF-02)', async () => {
    const matchId = await t.factory.match(teamA, teamB, { status: 'live' });
    const stream = await openStream(`${base}/v1/matches/${matchId}/stream`);
    expect(stream.res.headers.get('content-type')).toContain('text/event-stream');

    const snapshot = await stream.next();
    expect(snapshot.event).toBe('snapshot');
    expect([snapshot.data.score1, snapshot.data.score2]).toEqual([0, 0]);
    expect(t.bus.openStreams(matchId)).toBe(1);

    const started = Date.now();
    const put = await t.app.inject({
      method: 'PUT',
      url: `/v1/matches/${matchId}/score`,
      headers: editorA.auth,
      payload: { status: 'live', score1: 1, score2: 0, minute: 23 },
    });
    expect(put.statusCode).toBe(200);
    const update = await stream.next(2_000);
    expect(Date.now() - started).toBeLessThan(2_000);
    expect(update.event).toBe('score');
    expect(update.data).toMatchObject({ score1: 1, score2: 0, source: 'editor', detail: { kind: 'manual', minute: 23 } });

    // RNF-07: al salir del partido, la conexión se cierra y el servidor deja de contarla.
    stream.close();
    await new Promise((r) => setTimeout(r, 100));
    expect(t.bus.openStreams(matchId)).toBe(0);
  });

  it('un editor de otro equipo no corrige el marcador (RF-11, recorrido 5)', async () => {
    const matchId = await t.factory.match(teamA, teamB, { status: 'live' });
    const res = await t.app.inject({
      method: 'PUT',
      url: `/v1/matches/${matchId}/score`,
      headers: editorC.auth,
      payload: { status: 'live', score1: 5, score2: 0 },
    });
    expect(res.statusCode).toBe(403);
  });

  it('la corrección gana al proveedor hasta que el editor la suelta', async () => {
    const compId = await t.factory.competition('Liga de prueba', 'PD');
    const matchId = await t.factory.match(teamA, teamB, {
      status: 'live',
      source: 'provider',
      provider: 'football-data',
      providerRef: '123',
      competitionId: compId,
    });
    await t.db.query(`UPDATE matches SET provider_state = $2 WHERE id = $1`, [
      matchId,
      JSON.stringify({ status: 'live', score1: 2, score2: 2, detail: null }),
    ]);

    const override = await t.app.inject({
      method: 'PUT',
      url: `/v1/matches/${matchId}/score`,
      headers: editorA.auth,
      payload: { status: 'finished', score1: 3, score2: 2 },
    });
    expect(override.json()).toMatchObject({ status: 'finished', score1: 3, source: 'editor', manualOverride: true });

    const release = await t.app.inject({ method: 'DELETE', url: `/v1/matches/${matchId}/override`, headers: editorA.auth });
    expect(release.json()).toMatchObject({ status: 'live', score1: 2, score2: 2, source: 'provider', manualOverride: false });
  });

  it('dato viejo: se sirve el último valor con aviso, no un error (RF-10)', async () => {
    const matchId = await t.factory.match(teamA, teamC, { status: 'live', source: 'provider', provider: 'football-data', providerRef: '777' });
    t.clock.advance(10 * 60_000);
    const res = await t.app.inject({ method: 'GET', url: `/v1/matches/${matchId}` });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ stale: true, score1: 0, score2: 0 });
  });
});

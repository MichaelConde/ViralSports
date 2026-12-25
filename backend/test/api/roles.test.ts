import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestContext, type TestContext } from '../helpers.js';

/**
 * RNF-09 y recorrido 5: lectura libre, publicar exige sesión, y cada editor
 * solo actúa sobre sus equipos.
 */
describe('roles y permisos contra la API', () => {
  let t: TestContext;
  let teamA: string;
  let teamB: string;
  let editorA: Awaited<ReturnType<TestContext['factory']['editor']>>;
  let editorB: Awaited<ReturnType<TestContext['factory']['editor']>>;
  let fan: Awaited<ReturnType<TestContext['factory']['user']>>;
  let admin: Awaited<ReturnType<TestContext['factory']['user']>>;

  beforeAll(async () => {
    t = await createTestContext();
    teamA = await t.factory.team('Atlético Ribera');
    teamB = await t.factory.team('Montaña CF');
    editorA = await t.factory.editor([teamA], 'EditoraRibera');
    editorB = await t.factory.editor([teamB], 'EditorMontana');
    fan = await t.factory.user({ name: 'Aficionada' });
    admin = await t.factory.user({ admin: true, name: 'Administracion' });
  });
  afterAll(() => t.close());

  const news = (teamId: string) => ({
    teamId,
    title: 'Victoria en casa',
    summary: 'Resumen breve',
    body: 'Cuerpo de la noticia.',
  });

  it('un visitante lee sin cuenta (RF-19)', async () => {
    for (const url of ['/v1/sports', '/v1/teams', `/v1/teams/${teamA}`, '/v1/news', `/v1/teams/${teamA}/forum/threads`, '/v1/home']) {
      const res = await t.app.inject({ method: 'GET', url });
      expect(res.statusCode, url).toBe(200);
    }
  });

  it('busca equipos sin depender de tildes (RF-02)', async () => {
    const res = await t.app.inject({ method: 'GET', url: '/v1/teams?q=atletico' });
    expect(res.json().items.map((x: { name: string }) => x.name)).toEqual(['Atlético Ribera']);
  });

  it('publicar sin sesión falla (RNF-09)', async () => {
    const r1 = await t.app.inject({ method: 'POST', url: `/v1/teams/${teamA}/forum/threads`, payload: { title: 'Hola', body: 'x' } });
    expect(r1.statusCode).toBe(401);
    expect(r1.json().error.code).toBe('UNAUTHENTICATED');
    const r2 = await t.app.inject({ method: 'POST', url: '/v1/news', payload: news(teamA) });
    expect(r2.statusCode).toBe(401);
  });

  it('un token inventado no da acceso', async () => {
    const res = await t.app.inject({ method: 'GET', url: '/v1/me', headers: { authorization: 'Bearer aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' } });
    expect(res.statusCode).toBe(401);
  });

  it('editor publica noticia de su equipo; aficionado y editor de otro equipo no (RF-05)', async () => {
    const ok = await t.app.inject({ method: 'POST', url: '/v1/news', headers: editorA.auth, payload: news(teamA) });
    expect(ok.statusCode).toBe(201);
    expect(ok.json()).toMatchObject({ title: 'Victoria en casa', team: { id: teamA }, authorName: 'EditoraRibera' });

    const byFan = await t.app.inject({ method: 'POST', url: '/v1/news', headers: fan.auth, payload: news(teamA) });
    expect(byFan.statusCode).toBe(403);
    const byOther = await t.app.inject({ method: 'POST', url: '/v1/news', headers: editorB.auth, payload: news(teamA) });
    expect(byOther.statusCode).toBe(403);
    expect(byOther.json().error.code).toBe('FORBIDDEN_TEAM');
    const byAdmin = await t.app.inject({ method: 'POST', url: '/v1/news', headers: admin.auth, payload: news(teamA) });
    expect(byAdmin.statusCode).toBe(403);

    const page = await t.app.inject({ method: 'GET', url: `/v1/teams/${teamA}` });
    expect(page.json().news).toHaveLength(1);
  });

  it('una noticia propia que cita otro medio exige nombre y enlace juntos', async () => {
    const bad = await t.app.inject({
      method: 'POST',
      url: '/v1/news',
      headers: editorA.auth,
      payload: { ...news(teamA), sourceName: 'Diario X' },
    });
    expect(bad.statusCode).toBe(400);
    const ok = await t.app.inject({
      method: 'POST',
      url: '/v1/news',
      headers: editorA.auth,
      payload: { ...news(teamA), title: 'Según Diario X, renovación', sourceName: 'Diario X', sourceUrl: 'https://diariox.example/nota' },
    });
    expect(ok.statusCode).toBe(201);
    expect(ok.json().source).toEqual({ name: 'Diario X', url: 'https://diariox.example/nota' });
  });

  it('la portada solo admite imágenes subidas aquí (sin hotlinking)', async () => {
    const res = await t.app.inject({
      method: 'POST',
      url: '/v1/news',
      headers: editorA.auth,
      payload: { ...news(teamA), coverImagePath: 'https://otra-web.example/foto.jpg' },
    });
    expect(res.statusCode).toBe(400);
  });

  it('editor oculta en su foro; el de otro equipo recibe rechazo (RF-15)', async () => {
    const thread = await t.app.inject({
      method: 'POST',
      url: `/v1/teams/${teamA}/forum/threads`,
      headers: fan.auth,
      payload: { title: 'Previa del derbi', body: 'Mensaje ofensivo de prueba' },
    });
    expect(thread.statusCode).toBe(201);
    const posts = await t.app.inject({ method: 'GET', url: `/v1/forum/threads/${thread.json().id}/posts` });
    const postId = posts.json().items[0].id;

    const denied = await t.app.inject({ method: 'POST', url: `/v1/forum/posts/${postId}/hide`, headers: editorB.auth });
    expect(denied.statusCode).toBe(403);
    const deniedPin = await t.app.inject({
      method: 'POST',
      url: `/v1/forum/threads/${thread.json().id}/pin`,
      headers: editorB.auth,
      payload: { pinned: true },
    });
    expect(deniedPin.statusCode).toBe(403);

    expect((await t.app.inject({ method: 'POST', url: `/v1/forum/posts/${postId}/hide`, headers: editorA.auth })).statusCode).toBe(200);

    // El visitante ve el hueco, no el texto; el editor del equipo sí lo ve para poder restaurarlo.
    const asVisitor = await t.app.inject({ method: 'GET', url: `/v1/forum/threads/${thread.json().id}/posts` });
    expect(asVisitor.json().items[0]).toMatchObject({ state: 'hidden', body: null });
    const asEditor = await t.app.inject({ method: 'GET', url: `/v1/forum/threads/${thread.json().id}/posts`, headers: editorA.auth });
    expect(asEditor.json().items[0]).toMatchObject({ state: 'hidden', body: 'Mensaje ofensivo de prueba' });

    expect((await t.app.inject({ method: 'POST', url: `/v1/forum/posts/${postId}/restore`, headers: editorA.auth })).statusCode).toBe(200);
    const pin = await t.app.inject({
      method: 'POST',
      url: `/v1/forum/threads/${thread.json().id}/pin`,
      headers: editorA.auth,
      payload: { pinned: true },
    });
    expect(pin.statusCode).toBe(200);
    const list = await t.app.inject({ method: 'GET', url: `/v1/teams/${teamA}/forum/threads` });
    expect(list.json().pinned).toHaveLength(1);
  });

  it('cola de reportes: el editor ve la de su equipo; el administrador, la global (RF-16)', async () => {
    const thA = await t.app.inject({
      method: 'POST',
      url: `/v1/teams/${teamA}/forum/threads`,
      headers: editorB.auth,
      payload: { title: 'Hilo en A', body: 'spam spam' },
    });
    t.clock.advance(11_000);
    const thB = await t.app.inject({
      method: 'POST',
      url: `/v1/teams/${teamB}/forum/threads`,
      headers: editorA.auth,
      payload: { title: 'Hilo en B', body: 'otro spam' },
    });
    const firstPost = async (threadId: string) =>
      (await t.app.inject({ method: 'GET', url: `/v1/forum/threads/${threadId}/posts` })).json().items[0].id as string;
    const postA = await firstPost(thA.json().id);
    const postB = await firstPost(thB.json().id);

    for (const p of [postA, postB]) {
      const r = await t.app.inject({ method: 'POST', url: `/v1/forum/posts/${p}/report`, headers: fan.auth, payload: { reason: 'spam' } });
      expect(r.statusCode).toBe(202);
    }
    // Reportar dos veces lo mismo no duplica.
    await t.app.inject({ method: 'POST', url: `/v1/forum/posts/${postA}/report`, headers: fan.auth, payload: { reason: 'spam' } });

    const queueA = await t.app.inject({ method: 'GET', url: '/v1/moderation/reports', headers: editorA.auth });
    expect(queueA.json().items.map((r: { post: { id: string } }) => r.post.id)).toEqual([postA]);
    const queueAdmin = await t.app.inject({ method: 'GET', url: '/v1/moderation/reports', headers: admin.auth });
    expect(queueAdmin.json().items).toHaveLength(2);
    const queueFan = await t.app.inject({ method: 'GET', url: '/v1/moderation/reports', headers: fan.auth });
    expect(queueFan.statusCode).toBe(403);

    const reportB = queueAdmin.json().items.find((r: { post: { id: string } }) => r.post.id === postB).id;
    const deny = await t.app.inject({ method: 'POST', url: `/v1/moderation/reports/${reportB}/resolve`, headers: editorA.auth, payload: { action: 'hide' } });
    expect(deny.statusCode).toBe(403);
    const ok = await t.app.inject({ method: 'POST', url: `/v1/moderation/reports/${reportB}/resolve`, headers: admin.auth, payload: { action: 'hide' } });
    expect(ok.statusCode).toBe(200);
    const after = await t.app.inject({ method: 'GET', url: '/v1/moderation/reports', headers: admin.auth });
    expect(after.json().items).toHaveLength(1);
  });

  it('solo administración nombra editores y crea equipos', async () => {
    const byEditor = await t.app.inject({
      method: 'POST',
      url: '/v1/admin/teams',
      headers: editorA.auth,
      payload: { sportId: 'baloncesto', name: 'Halcones de Austin', shortName: 'Halcones' },
    });
    expect(byEditor.statusCode).toBe(403);
    const created = await t.app.inject({
      method: 'POST',
      url: '/v1/admin/teams',
      headers: admin.auth,
      payload: { sportId: 'baloncesto', name: 'Halcones de Austin', shortName: 'Halcones', primaryColor: '#AA3300' },
    });
    expect(created.statusCode).toBe(201);
    const grant = await t.app.inject({ method: 'PUT', url: `/v1/admin/teams/${created.json().id}/editors/${fan.id}`, headers: admin.auth });
    expect(grant.statusCode).toBe(200);
    const me = await t.app.inject({ method: 'GET', url: '/v1/me', headers: fan.auth });
    expect(me.json().editorTeams.map((x: { name: string }) => x.name)).toEqual(['Halcones de Austin']);
    // El administrador es una cuenta aparte: no puede ser editor.
    const selfGrant = await t.app.inject({ method: 'PUT', url: `/v1/admin/teams/${teamA}/editors/${admin.id}`, headers: admin.auth });
    expect(selfGrant.statusCode).toBe(400);
  });
});

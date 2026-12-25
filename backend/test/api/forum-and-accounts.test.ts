import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestContext, PASSWORD, type TestContext } from '../helpers.js';

describe('foro: reglas de publicación', () => {
  let t: TestContext;
  let team: string;
  let threadId: string;
  let user: Awaited<ReturnType<TestContext['factory']['user']>>;
  let other: Awaited<ReturnType<TestContext['factory']['user']>>;

  beforeAll(async () => {
    t = await createTestContext();
    team = await t.factory.team('Atlético Ribera');
    user = await t.factory.user({ name: 'Rapida' });
    other = await t.factory.user({ name: 'Otra' });
    const th = await t.app.inject({
      method: 'POST',
      url: `/v1/teams/${team}/forum/threads`,
      headers: other.auth,
      payload: { title: 'Hilo general', body: 'Primer mensaje' },
    });
    threadId = th.json().id;
  });
  afterAll(() => t.close());

  const reply = (auth: Record<string, string>, body: string) =>
    t.app.inject({ method: 'POST', url: `/v1/forum/threads/${threadId}/posts`, headers: auth, payload: { body } });

  it('el cuerpo se guarda como texto: una etiqueta script vuelve tal cual, sin ejecutarse (RNF-11)', async () => {
    const res = await reply(user.auth, '<script>alert("x")</script> hola');
    expect(res.statusCode).toBe(201);
    expect(res.json().body).toBe('<script>alert("x")</script> hola');
    expect(res.headers['content-type']).toContain('application/json');
  });

  it('como máximo un mensaje cada 10 s (RNF-10)', async () => {
    t.clock.advance(5_000);
    const tooSoon = await reply(user.auth, 'otra vez');
    expect(tooSoon.statusCode).toBe(429);
    expect(tooSoon.json().error.code).toBe('POST_TOO_SOON');
    expect(tooSoon.headers['retry-after']).toBe('5');
    t.clock.advance(5_000);
    expect((await reply(user.auth, 'ahora sí')).statusCode).toBe(201);
  });

  it('como máximo 30 por hora (RNF-10)', async () => {
    // Ya lleva 2 en esta hora.
    for (let i = 0; i < 28; i++) {
      t.clock.advance(10_000);
      expect((await reply(user.auth, `mensaje ${i}`)).statusCode).toBe(201);
    }
    t.clock.advance(10_000);
    const limit = await reply(user.auth, 'el 31');
    expect(limit.json().error.code).toBe('POST_HOURLY_LIMIT');
    t.clock.advance(60 * 60_000);
    expect((await reply(user.auth, 'nueva hora')).statusCode).toBe(201);
  });

  it('el autor edita o borra durante 15 minutos; después no; los demás nunca (RF-14)', async () => {
    t.clock.advance(10_000);
    const post = (await reply(other.auth, 'texto con erata')).json();
    const edit = (auth: Record<string, string>, body: string) =>
      t.app.inject({ method: 'PATCH', url: `/v1/forum/posts/${post.id}`, headers: auth, payload: { body } });

    expect((await edit(user.auth, 'no es mío')).statusCode).toBe(403);
    t.clock.advance(14 * 60_000);
    const ok = await edit(other.auth, 'texto con errata');
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toMatchObject({ body: 'texto con errata', editedAt: expect.any(String) });

    t.clock.advance(61_000);
    const late = await edit(other.auth, 'demasiado tarde');
    expect(late.json().error.code).toBe('EDIT_WINDOW_EXPIRED');
    const lateDelete = await t.app.inject({ method: 'DELETE', url: `/v1/forum/posts/${post.id}`, headers: other.auth });
    expect(lateDelete.statusCode).toBe(403);
  });

  it('borrar dentro de plazo deja el hueco "eliminado" sin texto', async () => {
    t.clock.advance(10_000);
    const post = (await reply(other.auth, 'me arrepiento')).json();
    expect((await t.app.inject({ method: 'DELETE', url: `/v1/forum/posts/${post.id}`, headers: other.auth })).statusCode).toBe(204);
    const list = await t.app.inject({ method: 'GET', url: `/v1/forum/threads/${threadId}/posts?limit=50` });
    const items = list.json().items as { id: string; state: string; body: string | null }[];
    expect(items.find((p) => p.id === post.id)).toMatchObject({ state: 'deleted', body: null });
  });
});

describe('cuentas (RF-17, RF-18)', () => {
  let t: TestContext;
  beforeAll(async () => {
    t = await createTestContext();
  });
  afterAll(() => t.close());

  it('registro, acceso, perfil y salida', async () => {
    const reg = await t.app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: { email: 'Lucia@Ejemplo.test', password: 'una-clave-larga', displayName: 'Lucía_10' },
    });
    expect(reg.statusCode).toBe(201);
    expect(reg.json().user).toMatchObject({ email: 'lucia@ejemplo.test', displayName: 'Lucía_10', role: 'user' });

    const dupEmail = await t.app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: { email: 'lucia@ejemplo.test', password: 'una-clave-larga', displayName: 'OtraLucia' },
    });
    expect(dupEmail.json().error.code).toBe('EMAIL_TAKEN');
    const dupName = await t.app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: { email: 'otra@ejemplo.test', password: 'una-clave-larga', displayName: 'lucía_10' },
    });
    expect(dupName.json().error.code).toBe('DISPLAY_NAME_TAKEN');

    const bad = await t.app.inject({ method: 'POST', url: '/v1/auth/login', payload: { email: 'lucia@ejemplo.test', password: 'mala-clave' } });
    expect(bad.json().error.code).toBe('INVALID_CREDENTIALS');
    const login = await t.app.inject({ method: 'POST', url: '/v1/auth/login', payload: { email: 'lucia@ejemplo.test', password: 'una-clave-larga' } });
    const auth = { authorization: `Bearer ${login.json().token}` };
    expect((await t.app.inject({ method: 'GET', url: '/v1/me', headers: auth })).statusCode).toBe(200);
    expect((await t.app.inject({ method: 'POST', url: '/v1/auth/logout', headers: auth })).statusCode).toBe(204);
    expect((await t.app.inject({ method: 'GET', url: '/v1/me', headers: auth })).statusCode).toBe(401);
  });

  it('recuperación: no revela si existe la cuenta, el código caduca y cierra sesiones', async () => {
    const u = await t.factory.user({ name: 'Olvidadiza' });
    const unknown = await t.app.inject({ method: 'POST', url: '/v1/auth/password/forgot', payload: { email: 'nadie@ejemplo.test' } });
    expect(unknown.statusCode).toBe(202);
    expect(t.mailer.sent).toHaveLength(0);

    await t.app.inject({ method: 'POST', url: '/v1/auth/password/forgot', payload: { email: u.email } });
    expect(t.mailer.sent).toHaveLength(1);
    const token = /código en la app: (\S+)/.exec(t.mailer.sent[0]!.text)![1]!;

    const reset = await t.app.inject({ method: 'POST', url: '/v1/auth/password/reset', payload: { token, newPassword: 'nueva-clave-segura' } });
    expect(reset.statusCode).toBe(204);
    expect((await t.app.inject({ method: 'GET', url: '/v1/me', headers: u.auth })).statusCode).toBe(401);
    const reuse = await t.app.inject({ method: 'POST', url: '/v1/auth/password/reset', payload: { token, newPassword: 'otra-clave-mas' } });
    expect(reuse.json().error.code).toBe('INVALID_RESET_TOKEN');
    const login = await t.app.inject({ method: 'POST', url: '/v1/auth/login', payload: { email: u.email, password: 'nueva-clave-segura' } });
    expect(login.statusCode).toBe(200);
  });

  it('borrar la cuenta anonimiza sus mensajes y revoca el rol de editor', async () => {
    const team = await t.factory.team('Halcones de Austin', 'baloncesto');
    const ed = await t.factory.editor([team], 'EditorQueSeVa');
    const th = await t.app.inject({
      method: 'POST',
      url: `/v1/teams/${team}/forum/threads`,
      headers: ed.auth,
      payload: { title: 'Bienvenida', body: 'Hola a todos' },
    });
    const bad = await t.app.inject({ method: 'DELETE', url: '/v1/me', headers: ed.auth, payload: { password: 'no-es' } });
    expect(bad.statusCode).toBe(401);
    const del = await t.app.inject({ method: 'DELETE', url: '/v1/me', headers: ed.auth, payload: { password: PASSWORD } });
    expect(del.statusCode).toBe(204);

    const posts = await t.app.inject({ method: 'GET', url: `/v1/forum/threads/${th.json().id}/posts` });
    expect(posts.json().items[0]).toMatchObject({ author: null, body: 'Hola a todos' });
    const { rows } = await t.db.query<{ email: string | null; password_hash: string | null; editors: number }>(
      `SELECT email, password_hash, (SELECT count(*)::int FROM team_editors WHERE user_id = u.id) AS editors FROM users u WHERE id = $1`,
      [ed.id],
    );
    expect(rows[0]).toEqual({ email: null, password_hash: null, editors: 0 });
    expect((await t.app.inject({ method: 'GET', url: '/v1/me', headers: ed.auth })).statusCode).toBe(401);
  });
});

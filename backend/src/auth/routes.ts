import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { audit, requireActor } from '../deps.js';
import type { Queryable } from '../db/db.js';
import { hashPassword, newToken, sha256, verifyPassword } from '../lib/crypto.js';
import { AppError } from '../lib/errors.js';
import { parse } from '../lib/validation.js';
import { createSession } from './sessions.js';

const RESERVED_NAMES = new Set(['admin', 'administrador', 'moderador', 'editor', 'viralsports', 'usuario eliminado']);

const DisplayName = z
  .string()
  .trim()
  .min(3)
  .max(30)
  .regex(/^[\p{L}\p{N}][\p{L}\p{N} ._-]*$/u, 'Solo letras, números, espacios, punto, guion y guion bajo')
  .refine((n) => !RESERVED_NAMES.has(n.toLowerCase()) && !n.toLowerCase().startsWith('usuario-eliminado'), {
    message: 'Nombre reservado',
  });

const Email = z.email().max(254).transform((e) => e.trim().toLowerCase());
const Password = z.string().min(10, 'Mínimo 10 caracteres').max(200);

const RegisterBody = z.object({ email: Email, password: Password, displayName: DisplayName });
const LoginBody = z.object({ email: Email, password: z.string().min(1).max(200) });
const ForgotBody = z.object({ email: Email });
const ResetBody = z.object({ token: z.string().min(20).max(200), newPassword: Password });
const PatchMeBody = z.object({ displayName: DisplayName });
const DeleteMeBody = z.object({ password: z.string().min(1).max(200) });

const AUTH_RATE = { rateLimit: { max: 10, timeWindow: '1 minute' } };

// Hash fijo para igualar tiempos cuando el correo no existe (no revela qué cuentas hay).
let dummyHash: string | null = null;

export async function authRoutes(app: FastifyInstance) {
  const { db, config, clock, mailer } = app.deps;

  async function assertNameFree(q: Queryable, displayName: string, exceptUserId?: string) {
    const { rows } = await q.query(
      `SELECT 1 FROM users WHERE lower(display_name) = lower($1) AND deleted_at IS NULL AND id IS DISTINCT FROM $2`,
      [displayName, exceptUserId ?? null],
    );
    if (rows.length) throw new AppError(409, 'DISPLAY_NAME_TAKEN', 'Ese nombre visible ya está en uso');
  }

  app.post('/auth/register', { config: AUTH_RATE }, async (req, reply) => {
    const body = parse(RegisterBody, req.body);
    const passwordHash = await hashPassword(body.password, config.PASSWORD_SCRYPT_N);
    const now = clock.now();
    const result = await db.tx(async (q) => {
      const { rows: taken } = await q.query('SELECT 1 FROM users WHERE lower(email) = $1', [body.email]);
      if (taken.length) throw new AppError(409, 'EMAIL_TAKEN', 'Ya existe una cuenta con ese correo');
      await assertNameFree(q, body.displayName);
      const { rows } = await q.query<{ id: string }>(
        `INSERT INTO users (email, password_hash, display_name, created_at) VALUES ($1, $2, $3, $4) RETURNING id`,
        [body.email, passwordHash, body.displayName, now],
      );
      const userId = rows[0]!.id;
      const token = await createSession(q, userId, config.SESSION_TTL_DAYS, now);
      return { userId, token };
    });
    reply.code(201);
    return { token: result.token, user: await loadMe(db, result.userId) };
  });

  app.post('/auth/login', { config: AUTH_RATE }, async (req) => {
    const body = parse(LoginBody, req.body);
    const { rows } = await db.query<{ id: string; password_hash: string | null }>(
      'SELECT id, password_hash FROM users WHERE lower(email) = $1 AND deleted_at IS NULL',
      [body.email],
    );
    const user = rows[0];
    if (!user?.password_hash) {
      dummyHash ??= await hashPassword('contraseña-ficticia', config.PASSWORD_SCRYPT_N);
      await verifyPassword(body.password, dummyHash);
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Correo o contraseña incorrectos');
    }
    if (!(await verifyPassword(body.password, user.password_hash))) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Correo o contraseña incorrectos');
    }
    const token = await createSession(db, user.id, config.SESSION_TTL_DAYS, clock.now());
    return { token, user: await loadMe(db, user.id) };
  });

  app.post('/auth/logout', async (req, reply) => {
    requireActor(req);
    await db.query('UPDATE sessions SET revoked_at = $2 WHERE id = $1', [req.sessionId, clock.now()]);
    reply.code(204);
  });

  // Siempre responde 202: no revela si el correo tiene cuenta.
  app.post('/auth/password/forgot', { config: AUTH_RATE }, async (req, reply) => {
    const body = parse(ForgotBody, req.body);
    const { rows } = await db.query<{ id: string }>(
      'SELECT id FROM users WHERE lower(email) = $1 AND deleted_at IS NULL',
      [body.email],
    );
    const user = rows[0];
    if (user) {
      const token = newToken();
      const now = clock.now();
      await db.query('INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES ($1, $2, $3)', [
        sha256(token),
        user.id,
        new Date(now.getTime() + 60 * 60_000),
      ]);
      await mailer.send({
        to: body.email,
        subject: 'Restablecer tu contraseña de ViralSports',
        text:
          `Has pedido restablecer tu contraseña.\n\n` +
          `Abre este enlace en el teléfono: ${config.APP_RESET_URL}?token=${token}\n\n` +
          `O pega este código en la app: ${token}\n\n` +
          `Caduca en 1 hora. Si no lo pediste, ignora este correo.`,
      });
    }
    reply.code(202);
    return { ok: true };
  });

  app.post('/auth/password/reset', { config: AUTH_RATE }, async (req, reply) => {
    const body = parse(ResetBody, req.body);
    const now = clock.now();
    const passwordHash = await hashPassword(body.newPassword, config.PASSWORD_SCRYPT_N);
    await db.tx(async (q) => {
      const { rows } = await q.query<{ user_id: string }>(
        `UPDATE password_resets SET used_at = $2
          WHERE token_hash = $1 AND used_at IS NULL AND expires_at > $2
          RETURNING user_id`,
        [sha256(body.token), now],
      );
      const userId = rows[0]?.user_id;
      if (!userId) throw new AppError(400, 'INVALID_RESET_TOKEN', 'El código no es válido o ha caducado');
      await q.query('UPDATE users SET password_hash = $2 WHERE id = $1 AND deleted_at IS NULL', [userId, passwordHash]);
      // Cambiar la contraseña cierra todas las sesiones abiertas.
      await q.query('UPDATE sessions SET revoked_at = $2 WHERE user_id = $1 AND revoked_at IS NULL', [userId, now]);
    });
    reply.code(204);
  });

  app.get('/me', async (req) => {
    const actor = requireActor(req);
    return loadMe(db, actor.id);
  });

  app.patch('/me', async (req) => {
    const actor = requireActor(req);
    const body = parse(PatchMeBody, req.body);
    await db.tx(async (q) => {
      await assertNameFree(q, body.displayName, actor.id);
      await q.query('UPDATE users SET display_name = $2 WHERE id = $1', [actor.id, body.displayName]);
    });
    return loadMe(db, actor.id);
  });

  /**
   * RF-18. Borrar la cuenta: se anonimiza en el acto (cumple de sobra el plazo de 30 días),
   * se revocan sesiones y rol de editor. Los mensajes quedan como "Usuario eliminado".
   */
  app.delete('/me', async (req, reply) => {
    const actor = requireActor(req);
    const body = parse(DeleteMeBody, req.body);
    const { rows } = await db.query<{ password_hash: string | null }>('SELECT password_hash FROM users WHERE id = $1', [
      actor.id,
    ]);
    const hash = rows[0]?.password_hash;
    if (!hash || !(await verifyPassword(body.password, hash))) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Contraseña incorrecta');
    }
    const now = clock.now();
    await db.tx(async (q) => {
      await q.query(
        `UPDATE users
            SET email = NULL, password_hash = NULL, deleted_at = $2,
                display_name = 'usuario-eliminado-' || substr(id::text, 1, 8)
          WHERE id = $1`,
        [actor.id, now],
      );
      await q.query('DELETE FROM team_editors WHERE user_id = $1', [actor.id]);
      await q.query('DELETE FROM password_resets WHERE user_id = $1', [actor.id]);
      await q.query('UPDATE sessions SET revoked_at = $2 WHERE user_id = $1 AND revoked_at IS NULL', [actor.id, now]);
      await audit(q, { actorId: actor.id, action: 'account.deleted', targetType: 'user', targetId: actor.id });
    });
    reply.code(204);
  });
}

export async function loadMe(q: Queryable, userId: string) {
  const { rows } = await q.query<{
    id: string;
    email: string;
    display_name: string;
    role: 'user' | 'admin';
    created_at: Date;
  }>('SELECT id, email, display_name, role, created_at FROM users WHERE id = $1', [userId]);
  const u = rows[0]!;
  const { rows: teams } = await q.query<{ id: string; name: string; short_name: string; sport_id: string }>(
    `SELECT t.id, t.name, t.short_name, t.sport_id
       FROM team_editors te JOIN teams t ON t.id = te.team_id
      WHERE te.user_id = $1 ORDER BY t.name`,
    [userId],
  );
  return {
    id: u.id,
    email: u.email,
    displayName: u.display_name,
    role: u.role,
    createdAt: u.created_at,
    editorTeams: teams.map((t) => ({ id: t.id, name: t.name, shortName: t.short_name, sportId: t.sport_id })),
  };
}

import type { Db, Queryable } from '../db/db.js';
import type { Actor } from '../domain/permissions.js';
import { newToken, sha256 } from '../lib/crypto.js';

/**
 * Sesiones con token opaco (no JWT): se revocan al instante al salir, al restablecer
 * la contraseña o al borrar la cuenta, y el rol de editor se lee de la base en cada
 * petición, así que retirarlo surte efecto sin esperar a que caduque nada.
 */
export async function createSession(q: Queryable, userId: string, ttlDays: number, now: Date): Promise<string> {
  const token = newToken();
  const expires = new Date(now.getTime() + ttlDays * 86_400_000);
  await q.query(
    `INSERT INTO sessions (user_id, token_hash, created_at, expires_at, last_used_at) VALUES ($1, $2, $3, $4, $3)`,
    [userId, sha256(token), now, expires],
  );
  return token;
}

interface SessionRow {
  session_id: string;
  user_id: string;
  role: 'user' | 'admin';
  last_used_at: Date;
  editor_team_ids: string[];
}

export async function resolveSession(db: Db, token: string, now: Date): Promise<{ actor: Actor; sessionId: string } | null> {
  const { rows } = await db.query<SessionRow>(
    `SELECT s.id AS session_id, u.id AS user_id, u.role, s.last_used_at,
            COALESCE(array_agg(te.team_id::text) FILTER (WHERE te.team_id IS NOT NULL), '{}') AS editor_team_ids
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       LEFT JOIN team_editors te ON te.user_id = u.id
      WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > $2 AND u.deleted_at IS NULL
      GROUP BY s.id, u.id`,
    [sha256(token), now],
  );
  const row = rows[0];
  if (!row) return null;
  // Se toca last_used_at como mucho una vez por hora para no escribir en cada lectura.
  if (now.getTime() - new Date(row.last_used_at).getTime() > 3_600_000) {
    await db.query('UPDATE sessions SET last_used_at = $2 WHERE id = $1', [row.session_id, now]);
  }
  return {
    sessionId: row.session_id,
    actor: { id: row.user_id, role: row.role, editorTeamIds: new Set(row.editor_team_ids) },
  };
}

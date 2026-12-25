/**
 * Tareas de arranque que la API no puede hacer sola (aún no existe ningún administrador).
 *
 *   npm run admin -- make-admin <email>
 *   npm run admin -- grant-editor <email> <slug-del-equipo>
 *   npm run admin -- revoke-editor <email> <slug-del-equipo>
 */
import { loadConfig } from '../src/config.js';
import { connectDb } from '../src/db/connect.js';
import { migrate } from '../src/db/migrate.js';

const [command, email, teamSlug] = process.argv.slice(2);
const usage = 'Uso: npm run admin -- make-admin <email> | grant-editor <email> <slug> | revoke-editor <email> <slug>';
if (!command || !email) {
  console.error(usage);
  process.exit(1);
}

const db = await connectDb(loadConfig().DATABASE_URL);
await migrate(db);
try {
  const { rows: users } = await db.query<{ id: string; role: string }>(
    'SELECT id, role FROM users WHERE lower(email) = lower($1) AND deleted_at IS NULL',
    [email],
  );
  const user = users[0];
  if (!user) throw new Error(`No existe la cuenta ${email}`);

  if (command === 'make-admin') {
    const { rows } = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM team_editors WHERE user_id = $1', [user.id]);
    if ((rows[0]?.n ?? 0) > 0) throw new Error('Esa cuenta es editora. El administrador debe ser una cuenta aparte.');
    await db.query("UPDATE users SET role = 'admin' WHERE id = $1", [user.id]);
    console.log(`${email} ahora es administrador.`);
  } else if (command === 'grant-editor' || command === 'revoke-editor') {
    if (!teamSlug) throw new Error(usage);
    const { rows: teams } = await db.query<{ id: string }>('SELECT id FROM teams WHERE slug = $1', [teamSlug]);
    const team = teams[0];
    if (!team) throw new Error(`No existe el equipo ${teamSlug}`);
    if (command === 'grant-editor') {
      if (user.role === 'admin') throw new Error('Una cuenta de administración no puede ser editora.');
      await db.query('INSERT INTO team_editors (team_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [team.id, user.id]);
      console.log(`${email} edita ahora ${teamSlug}.`);
    } else {
      await db.query('DELETE FROM team_editors WHERE team_id = $1 AND user_id = $2', [team.id, user.id]);
      console.log(`${email} ya no edita ${teamSlug}.`);
    }
  } else {
    throw new Error(usage);
  }
} catch (err) {
  console.error((err as Error).message);
  process.exitCode = 1;
} finally {
  await db.close();
}

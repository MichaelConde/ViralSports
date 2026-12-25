/**
 * Datos de demostración para desarrollo y para los recorridos Maestro.
 * Equipos y noticias FICTICIOS: no se copia nada de ningún medio real.
 *
 *   npm run seed                 → catálogo, cuentas, noticias, partidos manuales, foro
 *   SEED_PROVIDER=1 npm run seed → además activa la competición 'PD' de football-data.org
 */
import { loadConfig } from '../src/config.js';
import { connectDb } from '../src/db/connect.js';
import { migrate } from '../src/db/migrate.js';
import { hashPassword } from '../src/lib/crypto.js';
import { normalizeSearch, slugify } from '../src/lib/text.js';

const config = loadConfig();
if (config.NODE_ENV === 'production') throw new Error('La semilla no se ejecuta en producción.');
const password = process.env.SEED_PASSWORD;
if (!password || password.length < 10) throw new Error('Define SEED_PASSWORD (mínimo 10 caracteres) en .env');

const db = await connectDb(config.DATABASE_URL);
await migrate(db);

const { rows: existing } = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM users');
if ((existing[0]?.n ?? 0) > 0) {
  console.log('La base ya tiene datos; la semilla no hace nada.');
  await db.close();
  process.exit(0);
}

const now = new Date();
const at = (hours: number) => new Date(now.getTime() + hours * 3_600_000);
const hash = await hashPassword(password, config.PASSWORD_SCRYPT_N);

async function user(email: string, displayName: string, role: 'user' | 'admin' = 'user') {
  const { rows } = await db.query<{ id: string }>(
    'INSERT INTO users (email, password_hash, display_name, role) VALUES ($1, $2, $3, $4) RETURNING id',
    [email, hash, displayName, role],
  );
  return rows[0]!.id;
}

async function team(sportId: string, name: string, shortName: string, city: string, color: string) {
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO teams (sport_id, name, short_name, slug, search_name, city, primary_color)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [sportId, name, shortName, slugify(name), normalizeSearch(`${name} ${shortName} ${city}`), city, color],
  );
  return rows[0]!.id;
}

async function competition(sportId: string, name: string, provider: string | null = null, code: string | null = null, active = true) {
  const { rows } = await db.query<{ id: string }>(
    'INSERT INTO competitions (sport_id, name, slug, provider, provider_code, active) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id',
    [sportId, name, slugify(name), provider, code, active],
  );
  return rows[0]!.id;
}

// ── Cuentas (las contraseñas salen de SEED_PASSWORD) ──
const admin = await user('admin@viralsports.test', 'Administración VS', 'admin');
const editorRibera = await user('editora.ribera@viralsports.test', 'EditoraRibera');
const editorHalcones = await user('editor.halcones@viralsports.test', 'EditorHalcones');
const fan = await user('aficionada@viralsports.test', 'AficionadaRoja');

// ── Catálogo ficticio ──
const ligaFicticia = await competition('futbol', 'Liga Ficticia');
const ligaBasket = await competition('baloncesto', 'Liga Norteamericana Ficticia');
await competition('futbol', 'LaLiga (football-data.org)', 'football-data', 'PD', process.env.SEED_PROVIDER === '1');

const ribera = await team('futbol', 'Atlético Ribera', 'Ribera', 'Ribera del Sol', '#B3261E');
const montana = await team('futbol', 'Montaña CF', 'Montaña', 'Altavista', '#1E5AB3');
const costa = await team('futbol', 'Costa Brava FC', 'Costa', 'Puerto Claro', '#0F7B6C');
const halcones = await team('baloncesto', 'Halcones de Austin', 'Halcones', 'Austin', '#C8602A');
const toros = await team('baloncesto', 'Toros de Denver', 'Toros', 'Denver', '#5B2C83');
const osos = await team('futbol-americano', 'Osos del Norte', 'Osos', 'Duluth', '#2E4A2E');
await team('hockey-hielo', 'Lobos Helados', 'Lobos', 'Quebec', '#3A6EA5');
await team('beisbol', 'Piratas del Golfo', 'Piratas', 'Tampa', '#222222');

await db.query('INSERT INTO team_editors (team_id, user_id, granted_by) VALUES ($1, $2, $3), ($4, $5, $3)', [
  ribera,
  editorRibera,
  admin,
  halcones,
  editorHalcones,
]);

// ── Noticias propias ──
async function news(teamId: string, authorId: string, title: string, summary: string, body: string, hoursAgo: number, related: string[] = []) {
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO news (team_id, author_id, title, summary, body, status, published_at)
     VALUES ($1, $2, $3, $4, $5, 'published', $6) RETURNING id`,
    [teamId, authorId, title, summary, body, at(-hoursAgo)],
  );
  for (const t of [teamId, ...related]) {
    await db.query('INSERT INTO news_teams (news_id, team_id, is_primary) VALUES ($1, $2, $3)', [rows[0]!.id, t, t === teamId]);
  }
}
await news(
  ribera,
  editorRibera,
  'El Ribera prepara el derbi con la plantilla al completo',
  'El cuerpo técnico recupera a los lesionados antes del partido del fin de semana.',
  'La semana de entrenamientos terminó sin novedades en la enfermería.\n\nEl entrenador confirmó que podrá contar con todos sus jugadores para el derbi ante el Montaña CF.',
  3,
  [montana],
);
await news(
  ribera,
  editorRibera,
  'La cantera del Ribera gana el torneo de invierno',
  'El equipo juvenil se impuso en la final por 2-0.',
  'Los juveniles cerraron el año con un título. Dos goles en la segunda parte decidieron la final.',
  26,
);
await news(
  halcones,
  editorHalcones,
  'Los Halcones encadenan seis victorias',
  'La defensa exterior marca la diferencia en la racha del equipo.',
  'Seis triunfos seguidos colocan a los Halcones en lo alto de su conferencia.\n\nEl próximo rival serán los Toros de Denver.',
  5,
  [toros],
);

// ── Partidos manuales (el tablero existe antes de integrar ningún proveedor) ──
async function match(sportId: string, compId: string, t1: string, t2: string, homeSide: 1 | 2, kickoff: Date, status: string, s1: number | null, s2: number | null, detail: object | null, by: string) {
  await db.query(
    `INSERT INTO matches (sport_id, competition_id, team1_id, team2_id, home_side, kickoff_at, status, score1, score2, detail, source, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'editor', $11)`,
    [sportId, compId, t1, t2, homeSide, kickoff, status, s1, s2, detail ? JSON.stringify(detail) : null, by],
  );
}
await match('futbol', ligaFicticia, ribera, montana, 1, at(-1), 'live', 1, 0, { kind: 'manual', minute: 58, period: null }, editorRibera);
await match('futbol', ligaFicticia, costa, ribera, 1, at(-72), 'finished', 0, 2, null, editorRibera);
await match('futbol', ligaFicticia, ribera, costa, 1, at(70), 'scheduled', null, null, null, editorRibera);
// En baloncesto se lee visitante @ local: el local va segundo.
await match('baloncesto', ligaBasket, toros, halcones, 2, at(4), 'scheduled', null, null, null, editorHalcones);
await match('baloncesto', ligaBasket, halcones, toros, 1, at(-50), 'finished', 112, 104, null, editorHalcones);

// ── Plantilla y estadísticas editoriales ──
for (const [n, name, pos] of [
  [1, 'Iker Llorente', 'Portero'],
  [4, 'Dani Ferrer', 'Defensa'],
  [8, 'Hugo Salvatierra', 'Centrocampista'],
  [10, 'Mario Esquivel', 'Delantero'],
] as const) {
  await db.query('INSERT INTO players (team_id, name, position, shirt_number) VALUES ($1, $2, $3, $4)', [ribera, name, pos, n]);
}
await db.query(
  `INSERT INTO team_standings (team_id, competition_id, season, position, played, won, drawn, lost, points_for, points_against, points, source)
   VALUES ($1, $2, '2026-2027', 1, 24, 19, 0, 5, 2710, 2544, NULL, 'editor')`,
  [halcones, ligaBasket],
);

// ── Foro ──
const { rows: th } = await db.query<{ id: string }>(
  `INSERT INTO forum_threads (team_id, author_id, title, pinned, post_count, last_post_at) VALUES ($1, $2, $3, true, 2, $4) RETURNING id`,
  [ribera, editorRibera, 'Normas del foro del Ribera', at(-0.5)],
);
await db.query(
  `INSERT INTO forum_posts (thread_id, team_id, author_id, body, created_at) VALUES
   ($1, $2, $3, 'Respeto ante todo. Los mensajes ofensivos se ocultan.', $5),
   ($1, $2, $4, '¡Vamos Ribera! Hoy toca ganar el derbi.', $6)`,
  [th[0]!.id, ribera, editorRibera, fan, at(-2), at(-0.5)],
);
await db.query(
  `INSERT INTO forum_threads (team_id, author_id, title, post_count, last_post_at) VALUES ($1, $2, 'Previa del partido contra los Toros', 0, $3)`,
  [halcones, fan, at(-1)],
);

// ── Medios externos (ADR-002) ──
// Alias para el etiquetado automático de piezas externas.
await db.query(
  `INSERT INTO team_aliases (team_id, alias) VALUES ($1, 'Ribera'), ($2, 'Montaña CF'), ($3, 'Costa Brava'), ($4, 'Halcones')`,
  [ribera, montana, costa, halcones],
);

// Fuente FICTICIA de demostración (dominio reservado .test: no existe ningún medio detrás). Su feed lo
// sirve `npm run mock:provider`. Las fuentes reales se dan de alta con `npm run sources:import` y
// quedan DESACTIVADAS hasta que alguien lea sus términos (sources.example.json).
const { rows: demo } = await db.query<{ id: string }>(
  `INSERT INTO news_sources (slug, name, homepage_url, kind, endpoint_url, language, content_policy, max_excerpt_chars,
                             terms_url, terms_reviewed_at, terms_notes, attribution_template, enabled)
   VALUES ('diario-ejemplo', 'Diario Ejemplo (ficticio)', 'https://diario-ejemplo.test/', 'feed', $1, 'es', 'snippet', 200,
           'https://diario-ejemplo.test/terminos', $2, $3, 'Fuente: {source} · {author}', true)
   RETURNING id`,
  [
    process.env.MOCK_FEED_URL ?? 'http://localhost:4010/feeds/diario-ejemplo.xml',
    now,
    'Fuente inventada para desarrollo. No representa a ningún medio real.',
  ],
);
async function externalPiece(n: number, title: string, excerpt: string, author: string, hoursAgo: number, teams: string[]) {
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO external_articles (source_id, external_id, original_url, title, excerpt, author, language, published_at)
     VALUES ($1, $2, $3, $4, $5, $6, 'es', $7) RETURNING id`,
    [demo[0]!.id, `demo-${n}`, `https://diario-ejemplo.test/deportes/demo-${n}`, title, excerpt, author, at(-hoursAgo)],
  );
  for (const t of teams) await db.query('INSERT INTO external_article_teams (article_id, team_id) VALUES ($1, $2)', [rows[0]!.id, t]);
}
await externalPiece(1, 'El Atlético Ribera llega al derbi como líder', 'El equipo suma cinco victorias seguidas y recibe al Montaña CF con la grada llena.', 'Ana Ruiz', 1.5, [ribera, montana]);
await externalPiece(2, 'Los Halcones ganan en la prórroga', 'Un triple en el último segundo forzó la prórroga y el equipo de Austin acabó imponiéndose.', 'Luis Pérez', 6, [halcones]);
await externalPiece(3, 'Costa Brava FC renueva a su capitán', 'El club anunció la ampliación del contrato hasta 2029.', 'Redacción', 20, [costa]);

console.log('Semilla aplicada. Cuentas de demostración en scripts/seed.ts (contraseña: SEED_PASSWORD de .env).');
await db.close();

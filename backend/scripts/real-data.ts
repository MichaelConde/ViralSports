/**
 * Prepara una base con equipos y fuentes REALES (la semilla `npm run seed` es ficticia y se queda para las pruebas).
 *
 *   npm run real                         → crea el catálogo; fuentes y competiciones quedan APAGADAS
 *   npm run real -- --acepto-terminos    → además las enciende: quien lo ejecuta declara haber leído los términos
 *
 * Se puede repetir: no duplica ni pisa lo que ya exista.
 */
import { loadConfig } from '../src/config.js';
import { connectDb } from '../src/db/connect.js';
import { migrate } from '../src/db/migrate.js';
import { normalizeSearch, slugify } from '../src/lib/text.js';
import { activationProblems } from '../src/modules/external-news/domain/policy.js';
import { sourceCreateSchema } from '../src/modules/external-news/http/schemas.js';
import { inputToSourceShape, SourceRepo, type SourceInput } from '../src/modules/external-news/repo/source-repo.js';
import { PENDING_SOURCES, REAL_COMPETITIONS, REAL_SOURCES, REAL_TEAMS } from './real-catalog.js';

const accepted = process.argv.includes('--acepto-terminos');
const config = loadConfig();
const db = await connectDb(config.DATABASE_URL);
await migrate(db);

const { rows: demo } = await db.query("SELECT 1 FROM teams WHERE slug = 'atletico-ribera'");
if (demo.length) {
  console.error('Esta base tiene los equipos ficticios de la semilla. Usa otra (DATABASE_URL) para los datos reales.');
  await db.close();
  process.exit(1);
}

let created = 0;
let active = 0;
await db.tx(async (q) => {
  for (const t of REAL_TEAMS) {
    const slug = slugify(t.name);
    const alias = t.alias ?? [];
    const { rows } = await q.query<{ id: string }>(
      `INSERT INTO teams (sport_id, name, short_name, slug, search_name, city, country, primary_color)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (slug) DO NOTHING RETURNING id`,
      [t.sport, t.name, t.short, slug, normalizeSearch([t.name, t.short, t.city, ...alias].join(' ')), t.city, t.country, t.color],
    );
    let id = rows[0]?.id;
    if (id) {
      created++;
      for (const a of alias) await q.query('INSERT INTO team_aliases (team_id, alias) VALUES ($1, $2) ON CONFLICT DO NOTHING', [id, a]);
    } else {
      // Ya estaba: solo se añaden los números de proveedor nuevos; nombre y alias pudo cambiarlos un administrador.
      id = (await q.query<{ id: string }>('SELECT id FROM teams WHERE slug = $1', [slug])).rows[0]!.id;
    }
    const refs = [...(t.ol ?? []).map((ref) => ['openligadb', ref]), ...(t.fd ? [['football-data', t.fd]] : [])];
    for (const [provider, ref] of refs) {
      await q.query('INSERT INTO team_provider_refs (provider, provider_ref, team_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [provider, String(ref), id]);
    }
  }
  for (const c of REAL_COMPETITIONS) {
    await q.query(
      `INSERT INTO competitions (sport_id, name, slug, provider, provider_code, active) VALUES ('futbol', $1, $2, $3, $4, false)
       ON CONFLICT DO NOTHING`,
      [c.name, slugify(c.name), c.provider, c.code],
    );
    // Las condiciones de football-data.org se aceptan al registrarse para pedir la clave: sin clave no se enciende.
    if (c.provider === 'football-data' && !config.FOOTBALL_DATA_TOKEN) continue;
    if (accepted) {
      active++;
      await q.query('UPDATE competitions SET active = true WHERE provider = $1 AND provider_code = $2', [c.provider, c.code]);
    }
  }
});
console.log(`Equipos: ${created} nuevos de ${REAL_TEAMS.length}. Competiciones: ${REAL_COMPETITIONS.length} ${accepted ? `(${active} activas)` : '(sin tocar)'}.`);

const repo = new SourceRepo(db);
const ctx = { blockedHosts: config.NEWS_BLOCKED_HOSTS, commercialMode: config.APP_COMMERCIAL_MODE };
const plan = [...REAL_SOURCES.map((raw) => ({ raw, enable: accepted })), ...PENDING_SOURCES.map((raw) => ({ raw, enable: false }))];
for (const { raw, enable } of plan) {
  const input = sourceCreateSchema.parse({ ...raw, enabled: enable, termsReviewedAt: enable ? new Date() : null }) as SourceInput;
  if (enable) {
    const problems = activationProblems(inputToSourceShape(input), ctx);
    if (problems.length) {
      input.enabled = false;
      console.log(`! ${input.slug}: queda apagada. ${problems.join(' ')}`);
    }
  }
  const existing = await repo.getBySlug(input.slug);
  if (!existing) await repo.create(input);
  else if (input.enabled && !existing.enabled && !existing.disabledReason) {
    await repo.update(existing.id, { enabled: true, termsReviewedAt: input.termsReviewedAt });
  }
  console.log(`  ${input.slug}: ${(await repo.getBySlug(input.slug))!.enabled ? 'activa' : 'apagada'}`);
}
await db.close();

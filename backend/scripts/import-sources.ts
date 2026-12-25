/**
 * Importa fuentes de medios externos desde un JSON (ver sources.example.json).
 * Crea las que no existen y NUNCA activa una fuente que no supere la revisión de términos y licencia.
 *
 *   npm run sources:import -- sources.example.json
 */
import { readFile } from 'node:fs/promises';
import { loadConfig } from '../src/config.js';
import { connectDb } from '../src/db/connect.js';
import { migrate } from '../src/db/migrate.js';
import { activationProblems } from '../src/modules/external-news/domain/policy.js';
import { sourceCreateSchema } from '../src/modules/external-news/http/schemas.js';
import { inputToSourceShape, SourceRepo, type SourceInput } from '../src/modules/external-news/repo/source-repo.js';

const file = process.argv[2];
if (!file) {
  console.error('Uso: npm run sources:import -- <archivo.json>');
  process.exit(1);
}
const config = loadConfig();
const db = await connectDb(config.DATABASE_URL);
await migrate(db);
const repo = new SourceRepo(db);
const list = JSON.parse(await readFile(file, 'utf8')) as unknown[];
const ctx = { blockedHosts: config.NEWS_BLOCKED_HOSTS, commercialMode: config.APP_COMMERCIAL_MODE };

for (const raw of list) {
  const parsed = sourceCreateSchema.safeParse(raw);
  if (!parsed.success) {
    console.error(`Fuente no válida: ${JSON.stringify(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`))}`);
    continue;
  }
  const input = parsed.data as SourceInput;
  if (await repo.getBySlug(input.slug)) {
    console.log(`= ${input.slug}: ya existe, no se toca`);
    continue;
  }
  const problems = activationProblems(inputToSourceShape(input), ctx);
  if (input.enabled && problems.length) {
    input.enabled = false;
    console.log(`! ${input.slug}: se importa DESACTIVADA. ${problems.join(' ')}`);
  }
  await repo.create(input);
  console.log(`+ ${input.slug}: creada${input.enabled ? ' y activa' : ' (desactivada)'}`);
}
await db.close();

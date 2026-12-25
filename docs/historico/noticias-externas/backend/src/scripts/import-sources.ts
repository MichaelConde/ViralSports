import { readFile } from 'node:fs/promises';
import { loadConfig } from '../config.js';
import { openDb } from '../db/db.js';
import { migrate } from '../db/migrate.js';
import { activationProblems } from '../modules/external-news/domain/policy.js';
import { sourceCreateSchema } from '../modules/external-news/http/schemas.js';
import { inputToSourceShape, SourceRepo, type SourceInput } from '../modules/external-news/repo/source-repo.js';

/**
 * Importa fuentes desde un JSON (p. ej. sources.example.json). Crea las que no existen y
 * nunca activa una fuente que no supere la revisión de términos y licencia.
 */
const file = process.argv[2];
if (!file) {
  console.error('Uso: npm run sources:import -- <archivo.json>');
  process.exit(1);
}
const config = loadConfig();
const db = await openDb(config.databaseUrl);
await migrate(db);
const repo = new SourceRepo(db);
const list = JSON.parse(await readFile(file, 'utf8')) as unknown[];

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
  const problems = activationProblems(inputToSourceShape(input), config);
  if (input.enabled && problems.length) {
    input.enabled = false;
    console.log(`! ${input.slug}: se importa DESACTIVADA. ${problems.join(' ')}`);
  }
  await repo.create(input);
  console.log(`+ ${input.slug}: creada${input.enabled ? ' y activa' : ''}`);
}
await db.close();

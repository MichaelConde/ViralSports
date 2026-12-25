import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { connectDb } from '../../src/db/connect.js';
import type { Db } from '../../src/db/db.js';

describe('connectDb con PGlite en disco', () => {
  let base: string | undefined;
  let db: Db | undefined;

  afterEach(async () => {
    await db?.close();
    db = undefined;
    if (base) rmSync(base, { recursive: true, force: true });
    base = undefined;
  });

  // Con el proyecto recién copiado no existe `backend/.data`, y el valor por defecto es `pglite://./.data/dev`:
  // `npm run seed` fallaba con ENOENT porque PGlite solo crea la última carpeta (visto con encender.cmd).
  it('crea las carpetas intermedias que falten', async () => {
    base = mkdtempSync(path.join(tmpdir(), 'viralsports-pglite-'));
    const destino = path.join(base, '.data', 'dev');

    db = await connectDb(`pglite://${destino}`);

    const { rows } = await db.query<{ uno: number }>('SELECT 1 AS uno');
    expect(rows[0]?.uno).toBe(1);
  });
});

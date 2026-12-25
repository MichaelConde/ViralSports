import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { requireActor } from '../../deps.js';
import { isAdmin } from '../../domain/permissions.js';
import { AppError, forbidden } from '../../lib/errors.js';
import { parse } from '../../lib/validation.js';

const MAX_UPLOAD = 5 * 1024 * 1024;

/** Se mira la firma del archivo, no la extensión ni el Content-Type que manda el cliente. */
export function sniffImage(buf: Buffer): { ext: string; mime: string } | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { ext: 'jpg', mime: 'image/jpeg' };
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { ext: 'png', mime: 'image/png' };
  }
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    return { ext: 'webp', mime: 'image/webp' };
  }
  return null;
}

const ClientErrorBody = z.object({
  platform: z.enum(['android', 'ios', 'other']),
  appVersion: z.string().max(40),
  message: z.string().max(2000),
  stack: z.string().max(20_000).optional(),
});

export async function miscRoutes(app: FastifyInstance) {
  const { db, config, clock } = app.deps;

  app.get('/health', async () => {
    await db.query('SELECT 1');
    const { rows } = await db.query<{ last_success_at: Date | null }>(
      "SELECT last_success_at FROM worker_jobs WHERE name = 'live'",
    );
    return { ok: true, time: clock.now(), liveWorkerLastSuccess: rows[0]?.last_success_at ?? null };
  });

  /** Imágenes de editores (portadas, escudos). Nada de enlazar imágenes de otras webs. */
  app.post('/uploads', async (req, reply) => {
    const actor = requireActor(req);
    if (!isAdmin(actor) && actor.editorTeamIds.size === 0) throw forbidden('Solo editores y administración suben imágenes');
    const file = await req.file({ limits: { fileSize: MAX_UPLOAD, files: 1 } });
    if (!file) throw new AppError(400, 'VALIDATION_FAILED', 'Falta el archivo');
    const buf = await file.toBuffer();
    if (file.file.truncated) throw new AppError(413, 'PAYLOAD_TOO_LARGE', 'La imagen supera 5 MB');
    const kind = sniffImage(buf);
    if (!kind) throw new AppError(415, 'UNSUPPORTED_MEDIA', 'Solo JPEG, PNG o WebP');
    const now = clock.now();
    const rel = path.posix.join(String(now.getUTCFullYear()), String(now.getUTCMonth() + 1).padStart(2, '0'), `${randomUUID()}.${kind.ext}`);
    const abs = path.resolve(config.UPLOAD_DIR, rel);
    await mkdir(path.dirname(abs), { recursive: true });
    await writeFile(abs, buf, { flag: 'wx' });
    reply.code(201);
    return { path: `/media/${rel}`, mime: kind.mime, size: buf.length };
  });

  // RNF-14. Errores de la app: llegan a nuestra API, no a un tercero (la app solo habla con esta API).
  app.post('/telemetry/errors', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req, reply) => {
    const b = parse(ClientErrorBody, req.body);
    await db.query('INSERT INTO client_errors (platform, app_version, message, stack, created_at) VALUES ($1, $2, $3, $4, $5)', [
      b.platform,
      b.appVersion,
      b.message,
      b.stack ?? null,
      clock.now(),
    ]);
    reply.code(202);
    return { ok: true };
  });
}

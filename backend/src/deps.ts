import type { FastifyRequest } from 'fastify';
import type { Config } from './config.js';
import type { Db, Queryable } from './db/db.js';
import type { Actor } from './domain/permissions.js';
import type { Clock } from './lib/clock.js';
import { unauthenticated } from './lib/errors.js';
import type { Mailer } from './auth/mailer.js';
import type { MatchBus } from './realtime/match-bus.js';
import type { IngestService } from './modules/external-news/ingest/ingest-service.js';

/** Dependencias explícitas: nada de singletons globales, todo se sustituye en pruebas. */
export interface AppDeps {
  config: Config;
  db: Db;
  clock: Clock;
  mailer: Mailer;
  bus: MatchBus;
  /** Ingesta de medios externos compartida con el worker. Sin ella, las rutas crean la suya. */
  newsIngest?: IngestService;
}

declare module 'fastify' {
  interface FastifyInstance {
    deps: AppDeps;
  }
  interface FastifyRequest {
    actor: Actor | null;
    sessionId: string | null;
  }
}

export function requireActor(req: FastifyRequest): Actor {
  if (!req.actor) throw unauthenticated();
  return req.actor;
}

export interface AuditEntry {
  actorId: string | null;
  action: string;
  targetType: string;
  targetId: string;
  teamId?: string | null;
  meta?: Record<string, unknown>;
}

/** Registro de acciones de editores y administradores (quién ocultó, quién corrigió…). */
export async function audit(q: Queryable, e: AuditEntry): Promise<void> {
  await q.query(
    `INSERT INTO audit_log (actor_id, action, target_type, target_id, team_id, meta)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [e.actorId, e.action, e.targetType, e.targetId, e.teamId ?? null, e.meta ? JSON.stringify(e.meta) : null],
  );
}

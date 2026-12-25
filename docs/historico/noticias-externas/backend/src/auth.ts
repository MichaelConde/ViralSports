import fastifyJwt from '@fastify/jwt';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

export type Role = 'user' | 'editor' | 'admin';

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: { sub: string; role: Role };
    user: { sub: string; role: Role };
  }
}

/**
 * Autenticación por JWT. En la API completa el módulo de cuentas emite el token; este módulo
 * solo exige el rol. El administrador es una cuenta aparte (documento de arquitectura, Roles).
 */
export async function registerAuth(app: FastifyInstance, secret: string): Promise<void> {
  await app.register(fastifyJwt, { secret });
}

export function requireRole(role: Role) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    try {
      await request.jwtVerify();
    } catch {
      return reply.code(401).send({ error: 'no_autenticado', message: 'Inicia sesión para continuar.' });
    }
    if (request.user.role !== role) {
      return reply.code(403).send({ error: 'sin_permiso', message: 'Tu cuenta no tiene permiso para esta acción.' });
    }
  };
}

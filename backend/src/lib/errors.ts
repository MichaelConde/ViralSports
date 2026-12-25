/**
 * Códigos estables que la app traduce con sus archivos ARB. El `message` es para
 * desarrolladores; la interfaz nunca lo muestra tal cual.
 */
export type ErrorCode =
  | 'VALIDATION_FAILED'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'FORBIDDEN_TEAM'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'EMAIL_TAKEN'
  | 'DISPLAY_NAME_TAKEN'
  | 'INVALID_CREDENTIALS'
  | 'INVALID_RESET_TOKEN'
  | 'EDIT_WINDOW_EXPIRED'
  | 'POST_TOO_SOON'
  | 'POST_HOURLY_LIMIT'
  | 'RATE_LIMITED'
  | 'PAYLOAD_TOO_LARGE'
  | 'UNSUPPORTED_MEDIA'
  | 'TOO_MANY_STREAMS'
  | 'NOT_ACTIVATABLE'
  | 'INTERNAL';

export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
    readonly details?: unknown,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const notFound = (what = 'Recurso') => new AppError(404, 'NOT_FOUND', `${what} no encontrado`);
export const unauthenticated = () => new AppError(401, 'UNAUTHENTICATED', 'Hace falta iniciar sesión');
export const forbidden = (msg = 'No tienes permiso para esta acción') => new AppError(403, 'FORBIDDEN', msg);
export const forbiddenTeam = () =>
  new AppError(403, 'FORBIDDEN_TEAM', 'Solo los editores de este equipo pueden hacerlo');

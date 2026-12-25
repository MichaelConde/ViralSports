import { AppError } from '../lib/errors.js';

export const EDIT_WINDOW_MS = 15 * 60_000; // RF-14
export const MIN_INTERVAL_MS = 10_000; // RNF-10: un mensaje cada 10 s
export const MAX_PER_HOUR = 30; // RNF-10: 30 por hora

export function editableUntil(createdAt: Date): Date {
  return new Date(createdAt.getTime() + EDIT_WINDOW_MS);
}

export function isWithinEditWindow(createdAt: Date, now: Date): boolean {
  return now.getTime() < createdAt.getTime() + EDIT_WINDOW_MS;
}

export interface PostingHistory {
  lastPostAt: Date | null;
  postsLastHour: number;
}

/** Lanza un error con `retryAfterSeconds` si el usuario publica demasiado deprisa. */
export function assertCanPost(history: PostingHistory, now: Date): void {
  if (history.lastPostAt) {
    const elapsed = now.getTime() - history.lastPostAt.getTime();
    if (elapsed < MIN_INTERVAL_MS) {
      const wait = Math.ceil((MIN_INTERVAL_MS - elapsed) / 1000);
      throw new AppError(429, 'POST_TOO_SOON', 'Espera unos segundos antes de volver a publicar', undefined, wait);
    }
  }
  if (history.postsLastHour >= MAX_PER_HOUR) {
    throw new AppError(429, 'POST_HOURLY_LIMIT', 'Has alcanzado el máximo de mensajes por hora', undefined, 600);
  }
}

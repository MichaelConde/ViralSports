import { AppError } from './errors.js';

/** Cursor opaco para paginación por clave (fecha + id): estable aunque entren filas nuevas. */
export interface Cursor {
  at: string; // ISO
  id: string;
}

export function encodeCursor(at: Date, id: string): string {
  return Buffer.from(JSON.stringify({ at: at.toISOString(), id })).toString('base64url');
}

export function decodeCursor(raw: string | undefined): Cursor | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as Cursor;
    if (typeof parsed.at !== 'string' || typeof parsed.id !== 'string' || Number.isNaN(Date.parse(parsed.at))) {
      throw new Error('cursor');
    }
    return parsed;
  } catch {
    throw new AppError(400, 'VALIDATION_FAILED', 'Cursor no válido');
  }
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

/** Se piden `limit + 1` filas: si sobra una, hay página siguiente. */
export function toPage<T>(rows: T[], limit: number, keyOf: (row: T) => { at: Date; id: string }): Page<T> {
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const last = items[items.length - 1];
  return { items, nextCursor: hasMore && last ? encodeCursor(keyOf(last).at, keyOf(last).id) : null };
}

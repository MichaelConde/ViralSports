import type { ArticleDraft, NewsSource, SourceKind } from '../domain/types.js';
import type { PoliteFetcher } from '../fetch/polite-fetcher.js';

export interface AdapterContext {
  http: PoliteFetcher;
  /** Lee secretos del entorno del servidor. Nunca de la base ni del cliente. */
  secret: (envName: string) => string | undefined;
}

export type AdapterResult =
  | { status: 'not_modified'; httpStatus: 304 }
  | { status: 'ok'; httpStatus: number; items: ArticleDraft[]; etag: string | null; lastModified: string | null };

/**
 * Un adaptador traduce lo que un medio sindica (feed o API con licencia) al borrador interno.
 * No descarga páginas de artículos ni extrae contenido del HTML del sitio: solo usa lo que
 * el medio publica para ser reutilizado.
 */
export interface SourceAdapter {
  readonly kind: SourceKind;
  fetchLatest(source: NewsSource, ctx: AdapterContext): Promise<AdapterResult>;
}

export const MAX_ITEMS_PER_POLL = 50;

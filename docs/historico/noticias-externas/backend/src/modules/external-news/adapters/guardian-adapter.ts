import type { ArticleDraft, NewsSource } from '../domain/types.js';
import { FetchPolicyError } from '../fetch/errors.js';
import { MAX_ITEMS_PER_POLL, type AdapterContext, type AdapterResult, type SourceAdapter } from './adapter.js';

const BASE_URL = 'https://content.guardianapis.com/search';

/**
 * Ejemplo de API con clave y licencia (The Guardian Open Platform). Solo pide los campos que
 * la política de la fuente permite mostrar: si no hay licencia de texto completo, el cuerpo
 * ni siquiera se solicita. La clave se lee del entorno y nunca se guarda ni se registra.
 */
export class GuardianAdapter implements SourceAdapter {
  readonly kind = 'guardian' as const;

  buildUrl(source: NewsSource, apiKey: string): string {
    const cfg = source.adapterConfig as { section?: unknown; query?: unknown };
    const fields = ['trailText', 'byline'];
    if (source.policy.content === 'full_text') fields.push('bodyText');
    if (source.policy.image === 'licensed') fields.push('thumbnail');
    const params = new URLSearchParams({
      'order-by': 'newest',
      'page-size': String(Math.min(MAX_ITEMS_PER_POLL, 50)),
      'show-fields': fields.join(','),
      'api-key': apiKey,
    });
    if (typeof cfg.section === 'string' && cfg.section) params.set('section', cfg.section);
    if (typeof cfg.query === 'string' && cfg.query) params.set('q', cfg.query);
    return `${source.endpointUrl ?? BASE_URL}?${params.toString()}`;
  }

  async fetchLatest(source: NewsSource, ctx: AdapterContext): Promise<AdapterResult> {
    const envName = source.apiKeyEnv;
    const apiKey = envName ? ctx.secret(envName) : undefined;
    if (!apiKey) throw new FetchPolicyError(`Falta la variable de entorno ${envName ?? '(sin nombre)'} con la clave`, 'config');

    const res = await ctx.http.get(this.buildUrl(source, apiKey), { accept: 'application/json', checkRobots: false });
    if (res.status === 'not_modified') return res;
    return { status: 'ok', httpStatus: res.httpStatus, items: parseGuardianSearch(res.text), etag: null, lastModified: null };
  }
}

/** Exportado para las pruebas de contrato con el JSON de ejemplo guardado en el repositorio. */
export function parseGuardianSearch(json: string): ArticleDraft[] {
  const doc = JSON.parse(json) as { response?: { status?: string; message?: string; results?: unknown[] } };
  const response = doc.response;
  if (!response || response.status !== 'ok' || !Array.isArray(response.results)) {
    throw new Error(`Respuesta inesperada de la API: ${response?.message ?? 'sin campo response.results'}`);
  }
  return response.results.slice(0, MAX_ITEMS_PER_POLL).flatMap((r): ArticleDraft[] => {
    const item = r as {
      id?: string;
      webUrl?: string;
      webTitle?: string;
      webPublicationDate?: string;
      fields?: { trailText?: string; byline?: string; bodyText?: string; thumbnail?: string };
    };
    if (!item.id || !item.webUrl || !item.webTitle) return [];
    const date = item.webPublicationDate ? new Date(item.webPublicationDate) : null;
    return [
      {
        externalId: item.id,
        url: item.webUrl,
        title: item.webTitle,
        excerptHtml: item.fields?.trailText ?? null,
        bodyHtml: item.fields?.bodyText ?? null,
        author: item.fields?.byline ?? null,
        publishedAt: date && !Number.isNaN(date.getTime()) ? date : null,
        imageUrl: item.fields?.thumbnail ?? null,
        language: 'en',
      },
    ];
  });
}

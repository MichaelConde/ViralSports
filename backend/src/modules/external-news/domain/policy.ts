import type { ArticleDraft, NewsSource, SourcePolicy, StoredArticleFields } from './types.js';
import { canonicalUrl, htmlToText, hostIsBlocked, truncateAtWord } from './text.js';

/** Ningún extracto supera este tamaño, aunque se configure otro valor. */
export const SNIPPET_HARD_CAP = 300;
/** Los términos de un medio cambian: se pide releerlos una vez al año. */
export const TERMS_REVIEW_MAX_AGE_DAYS = 365;
const MAX_TITLE_CHARS = 400;

export interface PolicyContext {
  blockedHosts: readonly string[];
  commercialMode: boolean;
  now: Date;
}

/**
 * Motivos por los que una fuente no puede estar activa. Lista vacía = se puede activar.
 * La base de datos repite las reglas básicas con restricciones CHECK.
 */
export function activationProblems(
  source: Pick<NewsSource, 'homepageUrl' | 'endpointUrl' | 'kind' | 'apiKeyEnv' | 'policy'>,
  ctx: Omit<PolicyContext, 'now'>,
): string[] {
  const p = source.policy;
  const problems: string[] = [];
  if (!p.termsUrl) problems.push('Falta la URL de los términos de uso de la fuente.');
  if (!p.termsReviewedAt) problems.push('Registra la fecha en que revisaste los términos de uso antes de activar la fuente.');
  if (p.content === 'full_text' && (!p.licenseName || !p.licenseUrl)) {
    problems.push('Mostrar el texto completo exige una licencia explícita (nombre y URL). Citar la fuente no basta.');
  }
  if (p.image === 'licensed' && !p.licenseUrl) {
    problems.push('Mostrar imágenes exige una licencia que cubra las fotos.');
  }
  if (p.maxExcerptChars > SNIPPET_HARD_CAP) {
    problems.push(`El extracto no puede superar ${SNIPPET_HARD_CAP} caracteres.`);
  }
  if (ctx.commercialMode && !p.commercialUseAllowed) {
    problems.push('La app está en modo comercial y los términos de esta fuente no permiten uso comercial.');
  }
  for (const url of [source.homepageUrl, source.endpointUrl]) {
    if (url && hostIsBlocked(url, ctx.blockedHosts)) {
      problems.push('El dominio de esta fuente está bloqueado por configuración.');
      break;
    }
  }
  if (source.kind === 'feed' && !source.endpointUrl) problems.push('Una fuente de tipo feed necesita la URL del feed.');
  if (source.kind === 'guardian' && !source.apiKeyEnv) problems.push('Indica el nombre de la variable de entorno con la clave.');
  return problems;
}

export function termsReviewDue(policy: SourcePolicy, now: Date): boolean {
  if (!policy.termsReviewedAt) return true;
  const ageDays = (now.getTime() - policy.termsReviewedAt.getTime()) / 86_400_000;
  return ageDays > TERMS_REVIEW_MAX_AGE_DAYS;
}

export type DraftRejection =
  | 'url_invalida'
  | 'dominio_bloqueado'
  | 'sin_titulo'
  | 'titulo_largo'
  | 'fuera_de_retencion';

/**
 * Aplica la licencia de la fuente a lo que entregó el adaptador. Lo que la licencia no cubre
 * no llega a la base: el cuerpo solo se guarda con texto completo licenciado y las imágenes
 * solo con licencia de imágenes. Nunca se descarga la página del artículo.
 */
export function applyPolicy(
  draft: ArticleDraft,
  source: Pick<NewsSource, 'policy' | 'language'> & Partial<Pick<NewsSource, 'adapterConfig'>>,
  ctx: PolicyContext,
): { ok: true; fields: StoredArticleFields } | { ok: false; reason: DraftRejection } {
  const p = source.policy;
  const originalUrl = canonicalUrl(draft.url);
  if (!originalUrl) return { ok: false, reason: 'url_invalida' };
  if (hostIsBlocked(originalUrl, ctx.blockedHosts)) return { ok: false, reason: 'dominio_bloqueado' };

  const title = truncateAtWord(htmlToText(draft.title), MAX_TITLE_CHARS);
  if (!title) return { ok: false, reason: 'sin_titulo' };

  const publishedAt = draft.publishedAt && !Number.isNaN(draft.publishedAt.getTime()) ? draft.publishedAt : ctx.now;
  const ageDays = (ctx.now.getTime() - publishedAt.getTime()) / 86_400_000;
  if (ageDays > p.retentionDays) return { ok: false, reason: 'fuera_de_retencion' };

  const excerptLimit = Math.min(p.maxExcerptChars, SNIPPET_HARD_CAP);
  const excerptText = htmlToText(draft.excerptHtml);
  // Hay medios (ESPN) que no dejan modificar nada de su feed, tampoco recortarlo: o entra entero o no se muestra.
  const verbatim = source.adapterConfig?.verbatim === true;
  if (verbatim && [...htmlToText(draft.title)].length > MAX_TITLE_CHARS) return { ok: false, reason: 'titulo_largo' };
  const tooLong = verbatim && [...excerptText].length > excerptLimit;
  const excerpt = p.content === 'link_only' || !excerptText || tooLong ? null : truncateAtWord(excerptText, excerptLimit);

  const bodyText = p.content === 'full_text' ? htmlToText(draft.bodyHtml) : '';
  const imageUrl = p.image === 'licensed' ? httpsOrNull(draft.imageUrl) : null;
  const author = htmlToText(draft.author).slice(0, 200) || null;

  return {
    ok: true,
    fields: {
      externalId: draft.externalId.slice(0, 500),
      originalUrl,
      title,
      excerpt: excerpt || null,
      body: bodyText || null,
      author,
      imageUrl,
      language: draft.language ?? source.language,
      publishedAt,
    },
  };
}

/**
 * Segunda barrera al servir: si la política de la fuente se endureció después de guardar,
 * la respuesta ya respeta la política nueva aunque la purga aún no haya pasado.
 */
export function gateForDisplay(
  row: { excerpt: string | null; body: string | null; imageUrl: string | null },
  policy: SourcePolicy,
): { excerpt: string | null; body: string | null; imageUrl: string | null } {
  const limit = Math.min(policy.maxExcerptChars, SNIPPET_HARD_CAP);
  return {
    excerpt: policy.content === 'link_only' || !row.excerpt ? null : truncateAtWord(row.excerpt, limit),
    body: policy.content === 'full_text' ? row.body : null,
    imageUrl: policy.image === 'licensed' ? row.imageUrl : null,
  };
}

/** «Fuente: {source} · {author}» → «Fuente: BBC Sport · Ana Ruiz». Sin autor, se limpia el separador. */
export function renderAttribution(template: string, sourceName: string, author: string | null): string {
  return template
    .replaceAll('{source}', sourceName)
    .replaceAll('{author}', author ?? '')
    .replace(/[\s·,|\-–—]+$/u, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

const CONTENT_RANK = { link_only: 0, snippet: 1, full_text: 2 } as const;

/** Qué hay que borrar de lo ya guardado cuando la política pasa de `before` a `after`. */
export function fieldsToPurge(before: SourcePolicy, after: SourcePolicy): { excerpt: boolean; body: boolean; image: boolean; shortenExcerpt: boolean } {
  return {
    excerpt: after.content === 'link_only' && before.content !== 'link_only',
    body: after.content !== 'full_text' && before.content === 'full_text',
    image: after.image === 'none' && before.image === 'licensed',
    shortenExcerpt:
      CONTENT_RANK[after.content] >= CONTENT_RANK.snippet && after.maxExcerptChars < before.maxExcerptChars,
  };
}

function httpsOrNull(raw: string | null | undefined): string | null {
  const url = canonicalUrl(raw);
  return url && url.startsWith('https://') ? url : null;
}

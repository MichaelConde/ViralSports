import { activationProblems, gateForDisplay, renderAttribution, termsReviewDue } from '../domain/policy.js';
import type { NewsSource } from '../domain/types.js';
import type { Cursor, PublicArticleRow, TeamRef } from '../repo/article-repo.js';

/**
 * Contrato público de una noticia externa. Todos los textos son texto plano.
 * `originalUrl` y `attribution` son obligatorios: la app siempre muestra la fuente y el enlace.
 */
export interface PublicExternalArticle {
  id: string;
  kind: 'external';
  contentMode: 'link_only' | 'snippet' | 'full_text';
  title: string;
  excerpt: string | null;
  body: string | null;
  author: string | null;
  imageUrl: string | null;
  language: string | null;
  publishedAt: string;
  originalUrl: string;
  source: { slug: string; name: string; homepageUrl: string };
  attribution: { text: string; licenseName: string | null; licenseUrl: string | null; modificationsAllowed: boolean };
  teams: TeamRef[];
}

export function toPublicArticle(row: PublicArticleRow, teams: TeamRef[]): PublicExternalArticle {
  const gated = gateForDisplay(row, row.policy);
  return {
    id: row.id,
    kind: 'external',
    contentMode: row.policy.content,
    title: row.title,
    excerpt: gated.excerpt,
    body: gated.body,
    author: row.author,
    imageUrl: gated.imageUrl,
    language: row.language,
    publishedAt: row.publishedAt.toISOString(),
    originalUrl: row.originalUrl,
    source: row.source,
    attribution: {
      text: renderAttribution(row.policy.attributionTemplate, row.source.name, row.author),
      licenseName: row.policy.licenseName,
      licenseUrl: row.policy.licenseUrl,
      modificationsAllowed: row.policy.modificationsAllowed,
    },
    teams,
  };
}

export function toAdminSource(
  s: NewsSource,
  ctx: { blockedHosts: readonly string[]; commercialMode: boolean; now: Date; apiKeyConfigured: boolean },
) {
  return {
    id: s.id,
    slug: s.slug,
    name: s.name,
    homepageUrl: s.homepageUrl,
    kind: s.kind,
    endpointUrl: s.endpointUrl,
    adapterConfig: s.adapterConfig,
    apiKeyEnv: s.apiKeyEnv,
    apiKeyConfigured: ctx.apiKeyConfigured,
    language: s.language,
    contentPolicy: s.policy.content,
    maxExcerptChars: s.policy.maxExcerptChars,
    imagePolicy: s.policy.image,
    modificationsAllowed: s.policy.modificationsAllowed,
    commercialUseAllowed: s.policy.commercialUseAllowed,
    licenseName: s.policy.licenseName,
    licenseUrl: s.policy.licenseUrl,
    termsUrl: s.policy.termsUrl,
    termsReviewedAt: s.policy.termsReviewedAt?.toISOString() ?? null,
    termsNotes: s.termsNotes,
    termsReviewDue: termsReviewDue(s.policy, ctx.now),
    attributionTemplate: s.policy.attributionTemplate,
    retentionDays: s.policy.retentionDays,
    minPollIntervalS: s.minPollIntervalS,
    enabled: s.enabled,
    disabledReason: s.disabledReason,
    activationProblems: activationProblems(s, ctx),
    lastPolledAt: s.lastPolledAt?.toISOString() ?? null,
    lastSuccessAt: s.lastSuccessAt?.toISOString() ?? null,
    nextPollAt: s.nextPollAt?.toISOString() ?? null,
    consecutiveFailures: s.consecutiveFailures,
    lastError: s.lastError,
  };
}

export function encodeCursor(c: Cursor): string {
  return Buffer.from(JSON.stringify([c.publishedAt.toISOString(), c.id])).toString('base64url');
}

export function decodeCursor(raw: string | undefined): Cursor | null | 'invalid' {
  if (!raw) return null;
  try {
    const [iso, id] = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as [string, string];
    const publishedAt = new Date(iso);
    if (Number.isNaN(publishedAt.getTime()) || !/^[0-9a-f-]{36}$/i.test(id)) return 'invalid';
    return { publishedAt, id };
  } catch {
    return 'invalid';
  }
}

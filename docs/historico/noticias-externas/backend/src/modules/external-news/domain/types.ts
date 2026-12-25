/** Qué parte de una pieza externa se puede guardar y mostrar. */
export type ContentPolicy = 'link_only' | 'snippet' | 'full_text';
export type ImagePolicy = 'none' | 'licensed';
export type SourceKind = 'feed' | 'guardian';

export interface SourcePolicy {
  content: ContentPolicy;
  /** Tope del extracto en modo snippet. Nunca mayor que SNIPPET_HARD_CAP. */
  maxExcerptChars: number;
  image: ImagePolicy;
  /** false: no se traduce, resume ni reescribe el cuerpo (p. ej. licencias CC BY-ND). */
  modificationsAllowed: boolean;
  commercialUseAllowed: boolean;
  licenseName: string | null;
  licenseUrl: string | null;
  termsUrl: string | null;
  termsReviewedAt: Date | null;
  attributionTemplate: string;
  retentionDays: number;
}

export interface NewsSource {
  id: string;
  slug: string;
  name: string;
  homepageUrl: string;
  kind: SourceKind;
  endpointUrl: string | null;
  adapterConfig: Record<string, unknown>;
  apiKeyEnv: string | null;
  language: string;
  policy: SourcePolicy;
  termsNotes: string | null;
  minPollIntervalS: number;
  enabled: boolean;
  disabledReason: string | null;
  etag: string | null;
  lastModified: string | null;
  lastPolledAt: Date | null;
  lastSuccessAt: Date | null;
  nextPollAt: Date | null;
  consecutiveFailures: number;
  lastError: string | null;
}

/** Lo que un adaptador entrega: todo lo que el medio sindica, antes de aplicar la licencia. */
export interface ArticleDraft {
  externalId: string;
  url: string;
  title: string;
  excerptHtml?: string | null;
  bodyHtml?: string | null;
  author?: string | null;
  publishedAt?: Date | null;
  imageUrl?: string | null;
  language?: string | null;
}

/** Lo que se guarda tras aplicar la política de la fuente. Todo en texto plano. */
export interface StoredArticleFields {
  externalId: string;
  originalUrl: string;
  title: string;
  excerpt: string | null;
  body: string | null;
  author: string | null;
  imageUrl: string | null;
  language: string | null;
  publishedAt: Date;
}

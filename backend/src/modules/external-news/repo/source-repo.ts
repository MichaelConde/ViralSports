import type { Queryable } from '../../../db/db.js';
import type { ContentPolicy, ImagePolicy, NewsSource, SourceKind } from '../domain/types.js';

/** Campos editables por el administrador, en camelCase. */
export interface SourceInput {
  slug: string;
  name: string;
  homepageUrl: string;
  kind: SourceKind;
  endpointUrl: string | null;
  adapterConfig: Record<string, unknown>;
  apiKeyEnv: string | null;
  language: string;
  contentPolicy: ContentPolicy;
  maxExcerptChars: number;
  imagePolicy: ImagePolicy;
  modificationsAllowed: boolean;
  commercialUseAllowed: boolean;
  licenseName: string | null;
  licenseUrl: string | null;
  termsUrl: string | null;
  termsReviewedAt: Date | null;
  termsNotes: string | null;
  attributionTemplate: string;
  retentionDays: number;
  minPollIntervalS: number;
  enabled: boolean;
}

const COLUMNS: Record<keyof SourceInput, string> = {
  slug: 'slug',
  name: 'name',
  homepageUrl: 'homepage_url',
  kind: 'kind',
  endpointUrl: 'endpoint_url',
  adapterConfig: 'adapter_config',
  apiKeyEnv: 'api_key_env',
  language: 'language',
  contentPolicy: 'content_policy',
  maxExcerptChars: 'max_excerpt_chars',
  imagePolicy: 'image_policy',
  modificationsAllowed: 'modifications_allowed',
  commercialUseAllowed: 'commercial_use_allowed',
  licenseName: 'license_name',
  licenseUrl: 'license_url',
  termsUrl: 'terms_url',
  termsReviewedAt: 'terms_reviewed_at',
  termsNotes: 'terms_notes',
  attributionTemplate: 'attribution_template',
  retentionDays: 'retention_days',
  minPollIntervalS: 'min_poll_interval_s',
  enabled: 'enabled',
};

export interface PollLogEntry {
  sourceId: string;
  startedAt: Date;
  durationMs: number;
  outcome: 'ok' | 'not_modified' | 'error' | 'skipped';
  httpStatus: number | null;
  requestsMade: number;
  itemsSeen: number;
  itemsNew: number;
  itemsUpdated: number;
  message: string | null;
}

export class SourceRepo {
  constructor(private readonly db: Queryable) {}

  async list(): Promise<NewsSource[]> {
    const { rows } = await this.db.query('SELECT * FROM news_sources ORDER BY name');
    return rows.map(rowToSource);
  }

  async get(id: string): Promise<NewsSource | null> {
    const { rows } = await this.db.query('SELECT * FROM news_sources WHERE id = $1', [id]);
    return rows[0] ? rowToSource(rows[0]) : null;
  }

  async getBySlug(slug: string): Promise<NewsSource | null> {
    const { rows } = await this.db.query('SELECT * FROM news_sources WHERE slug = $1', [slug]);
    return rows[0] ? rowToSource(rows[0]) : null;
  }

  async create(input: SourceInput): Promise<NewsSource> {
    const keys = Object.keys(COLUMNS) as (keyof SourceInput)[];
    const cols = keys.map((k) => COLUMNS[k]);
    const values = keys.map((k) => toDbValue(k, input[k]));
    const { rows } = await this.db.query(
      `INSERT INTO news_sources (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING *`,
      values,
    );
    return rowToSource(rows[0]!);
  }

  async update(id: string, patch: Partial<SourceInput>, extra: { disabledReason?: string | null } = {}): Promise<NewsSource | null> {
    const sets: string[] = [];
    const values: unknown[] = [];
    for (const key of Object.keys(patch) as (keyof SourceInput)[]) {
      if (!(key in COLUMNS) || patch[key] === undefined) continue;
      values.push(toDbValue(key, patch[key]));
      sets.push(`${COLUMNS[key]} = $${values.length}`);
    }
    if ('disabledReason' in extra) {
      values.push(extra.disabledReason);
      sets.push(`disabled_reason = $${values.length}`);
    }
    if (patch.enabled === true) {
      sets.push('disabled_reason = NULL', 'next_poll_at = now()', 'consecutive_failures = 0');
    }
    if (sets.length === 0) return this.get(id);
    values.push(id);
    const { rows } = await this.db.query(
      `UPDATE news_sources SET ${sets.join(', ')}, updated_at = now() WHERE id = $${values.length} RETURNING *`,
      values,
    );
    return rows[0] ? rowToSource(rows[0]) : null;
  }

  async dueForPoll(now: Date, limit = 50): Promise<NewsSource[]> {
    const { rows } = await this.db.query(
      `SELECT * FROM news_sources
        WHERE enabled AND (next_poll_at IS NULL OR next_poll_at <= $1)
        ORDER BY next_poll_at NULLS FIRST LIMIT $2`,
      [now, limit],
    );
    return rows.map(rowToSource);
  }

  async recordSuccess(id: string, s: { now: Date; nextPollAt: Date; etag: string | null; lastModified: string | null }): Promise<void> {
    await this.db.query(
      `UPDATE news_sources
          SET last_polled_at = $2, last_success_at = $2, next_poll_at = $3,
              etag = COALESCE($4, etag), last_modified = COALESCE($5, last_modified),
              consecutive_failures = 0, last_error = NULL
        WHERE id = $1`,
      [id, s.now, s.nextPollAt, s.etag, s.lastModified],
    );
  }

  async recordFailure(id: string, f: { now: Date; nextPollAt: Date; error: string }): Promise<void> {
    await this.db.query(
      `UPDATE news_sources
          SET last_polled_at = $2, next_poll_at = $3,
              consecutive_failures = consecutive_failures + 1, last_error = $4
        WHERE id = $1`,
      [id, f.now, f.nextPollAt, f.error.slice(0, 500)],
    );
  }

  async postpone(id: string, nextPollAt: Date, reason: string): Promise<void> {
    await this.db.query('UPDATE news_sources SET next_poll_at = $2, last_error = $3 WHERE id = $1', [id, nextPollAt, reason]);
  }

  async logPoll(e: PollLogEntry): Promise<void> {
    await this.db.query(
      `INSERT INTO news_source_polls
         (source_id, started_at, duration_ms, outcome, http_status, requests_made, items_seen, items_new, items_updated, message)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [e.sourceId, e.startedAt, e.durationMs, e.outcome, e.httpStatus, e.requestsMade, e.itemsSeen, e.itemsNew, e.itemsUpdated, e.message],
    );
  }

  async listPolls(sourceId: string, limit: number): Promise<PollLogEntry[]> {
    const { rows } = await this.db.query<Record<string, any>>(
      'SELECT * FROM news_source_polls WHERE source_id = $1 ORDER BY started_at DESC LIMIT $2',
      [sourceId, limit],
    );
    return rows.map((r) => ({
      sourceId: r.source_id,
      startedAt: r.started_at,
      durationMs: r.duration_ms,
      outcome: r.outcome,
      httpStatus: r.http_status,
      requestsMade: r.requests_made,
      itemsSeen: r.items_seen,
      itemsNew: r.items_new,
      itemsUpdated: r.items_updated,
      message: r.message,
    }));
  }
}

function toDbValue(key: keyof SourceInput, value: unknown): unknown {
  if (key === 'adapterConfig') return JSON.stringify(value ?? {});
  return value;
}

export function rowToSource(r: Record<string, any>): NewsSource {
  return {
    id: r.id,
    slug: r.slug,
    name: r.name,
    homepageUrl: r.homepage_url,
    kind: r.kind,
    endpointUrl: r.endpoint_url,
    adapterConfig: typeof r.adapter_config === 'string' ? JSON.parse(r.adapter_config) : (r.adapter_config ?? {}),
    apiKeyEnv: r.api_key_env,
    language: r.language,
    policy: {
      content: r.content_policy,
      maxExcerptChars: r.max_excerpt_chars,
      image: r.image_policy,
      modificationsAllowed: r.modifications_allowed,
      commercialUseAllowed: r.commercial_use_allowed,
      licenseName: r.license_name,
      licenseUrl: r.license_url,
      termsUrl: r.terms_url,
      termsReviewedAt: r.terms_reviewed_at,
      attributionTemplate: r.attribution_template,
      retentionDays: r.retention_days,
    },
    termsNotes: r.terms_notes,
    minPollIntervalS: r.min_poll_interval_s,
    enabled: r.enabled,
    disabledReason: r.disabled_reason,
    etag: r.etag,
    lastModified: r.last_modified,
    lastPolledAt: r.last_polled_at,
    lastSuccessAt: r.last_success_at,
    nextPollAt: r.next_poll_at,
    consecutiveFailures: r.consecutive_failures,
    lastError: r.last_error,
  };
}

/** Convierte una fuente guardada en el input editable (para validar un PATCH sobre el estado final). */
export function sourceToInput(s: NewsSource): SourceInput {
  return {
    slug: s.slug,
    name: s.name,
    homepageUrl: s.homepageUrl,
    kind: s.kind,
    endpointUrl: s.endpointUrl,
    adapterConfig: s.adapterConfig,
    apiKeyEnv: s.apiKeyEnv,
    language: s.language,
    contentPolicy: s.policy.content,
    maxExcerptChars: s.policy.maxExcerptChars,
    imagePolicy: s.policy.image,
    modificationsAllowed: s.policy.modificationsAllowed,
    commercialUseAllowed: s.policy.commercialUseAllowed,
    licenseName: s.policy.licenseName,
    licenseUrl: s.policy.licenseUrl,
    termsUrl: s.policy.termsUrl,
    termsReviewedAt: s.policy.termsReviewedAt,
    termsNotes: s.termsNotes,
    attributionTemplate: s.policy.attributionTemplate,
    retentionDays: s.policy.retentionDays,
    minPollIntervalS: s.minPollIntervalS,
    enabled: s.enabled,
  };
}

export function inputToSourceShape(i: SourceInput): Pick<NewsSource, 'homepageUrl' | 'endpointUrl' | 'kind' | 'apiKeyEnv' | 'policy'> {
  return {
    homepageUrl: i.homepageUrl,
    endpointUrl: i.endpointUrl,
    kind: i.kind,
    apiKeyEnv: i.apiKeyEnv,
    policy: {
      content: i.contentPolicy,
      maxExcerptChars: i.maxExcerptChars,
      image: i.imagePolicy,
      modificationsAllowed: i.modificationsAllowed,
      commercialUseAllowed: i.commercialUseAllowed,
      licenseName: i.licenseName,
      licenseUrl: i.licenseUrl,
      termsUrl: i.termsUrl,
      termsReviewedAt: i.termsReviewedAt,
      attributionTemplate: i.attributionTemplate,
      retentionDays: i.retentionDays,
    },
  };
}

import type { Queryable } from '../../../db/db.js';
import type { SourcePolicy, StoredArticleFields } from '../domain/types.js';
import { SNIPPET_HARD_CAP } from '../domain/policy.js';
import { nameVariants, type TeamTerms } from '../domain/team-matcher.js';

export interface PublicArticleRow {
  id: string;
  title: string;
  excerpt: string | null;
  body: string | null;
  author: string | null;
  imageUrl: string | null;
  language: string | null;
  publishedAt: Date;
  originalUrl: string;
  source: { slug: string; name: string; homepageUrl: string };
  policy: SourcePolicy;
}

export interface TeamRef {
  id: string;
  slug: string;
  name: string;
}

export interface Cursor {
  publishedAt: Date;
  id: string;
}

const PUBLIC_SELECT = `
  SELECT a.id, a.title, a.excerpt, a.body, a.author, a.image_url, a.language, a.published_at, a.original_url,
         s.slug AS source_slug, s.name AS source_name, s.homepage_url AS source_homepage,
         s.content_policy, s.max_excerpt_chars, s.image_policy, s.modifications_allowed, s.commercial_use_allowed,
         s.license_name, s.license_url, s.terms_url, s.terms_reviewed_at, s.attribution_template, s.retention_days
    FROM external_articles a
    JOIN news_sources s ON s.id = a.source_id
   WHERE s.enabled AND (NOT $1::boolean OR s.commercial_use_allowed)`;

export class ArticleRepo {
  constructor(private readonly db: Queryable) {}

  /** Inserta o actualiza (el medio corrige titulares). Devuelve null si no cambió nada. */
  async upsert(sourceId: string, f: StoredArticleFields): Promise<{ id: string; inserted: boolean } | null> {
    const { rows } = await this.db.query<{ id: string; inserted: boolean }>(
      `INSERT INTO external_articles
         (source_id, external_id, original_url, title, excerpt, body, author, image_url, language, published_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       ON CONFLICT (source_id, external_id) DO UPDATE
         SET original_url = EXCLUDED.original_url, title = EXCLUDED.title, excerpt = EXCLUDED.excerpt,
             body = EXCLUDED.body, author = EXCLUDED.author, image_url = EXCLUDED.image_url,
             language = EXCLUDED.language, updated_at = now()
         WHERE (external_articles.original_url, external_articles.title, external_articles.excerpt, external_articles.body,
                external_articles.author, external_articles.image_url)
               IS DISTINCT FROM
               (EXCLUDED.original_url, EXCLUDED.title, EXCLUDED.excerpt, EXCLUDED.body, EXCLUDED.author, EXCLUDED.image_url)
       RETURNING id, (xmax = 0) AS inserted`,
      [sourceId, f.externalId, f.originalUrl, f.title, f.excerpt, f.body, f.author, f.imageUrl, f.language, f.publishedAt],
    );
    return rows[0] ?? null;
  }

  async tagTeams(articleId: string, teamIds: string[]): Promise<void> {
    for (const teamId of teamIds) {
      await this.db.query(
        'INSERT INTO external_article_teams (article_id, team_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [articleId, teamId],
      );
    }
  }

  async suppressedIds(sourceId: string): Promise<Set<string>> {
    const { rows } = await this.db.query<{ external_id: string }>(
      'SELECT external_id FROM external_article_suppressions WHERE source_id = $1',
      [sourceId],
    );
    return new Set(rows.map((r) => r.external_id));
  }

  async listPublic(q: {
    teamSlug?: string | null;
    teamIds?: readonly string[] | null;
    cursor: Cursor | null;
    limit: number;
    commercialMode: boolean;
  }): Promise<PublicArticleRow[]> {
    const params: unknown[] = [q.commercialMode];
    let sql = PUBLIC_SELECT;
    if (q.teamSlug) {
      params.push(q.teamSlug);
      sql += ` AND EXISTS (SELECT 1 FROM external_article_teams at JOIN teams t ON t.id = at.team_id
                            WHERE at.article_id = a.id AND t.slug = $${params.length})`;
    }
    if (q.teamIds?.length) {
      params.push(q.teamIds);
      sql += ` AND EXISTS (SELECT 1 FROM external_article_teams at
                            WHERE at.article_id = a.id AND at.team_id = ANY($${params.length}::uuid[]))`;
    }
    if (q.cursor) {
      params.push(q.cursor.publishedAt, q.cursor.id);
      sql += ` AND (a.published_at, a.id) < ($${params.length - 1}::timestamptz, $${params.length}::uuid)`;
    }
    params.push(q.limit);
    sql += ` ORDER BY a.published_at DESC, a.id DESC LIMIT $${params.length}`;
    const { rows } = await this.db.query(sql, params);
    return rows.map(toPublicRow);
  }

  async getPublic(id: string, commercialMode: boolean): Promise<PublicArticleRow | null> {
    const { rows } = await this.db.query(`${PUBLIC_SELECT} AND a.id = $2`, [commercialMode, id]);
    return rows[0] ? toPublicRow(rows[0]) : null;
  }

  async teamsFor(articleIds: string[]): Promise<Map<string, TeamRef[]>> {
    const map = new Map<string, TeamRef[]>();
    if (articleIds.length === 0) return map;
    const { rows } = await this.db.query<{ article_id: string; id: string; slug: string; name: string }>(
      `SELECT at.article_id, t.id, t.slug, t.name
         FROM external_article_teams at JOIN teams t ON t.id = at.team_id
        WHERE at.article_id = ANY($1::uuid[])
        ORDER BY t.name`,
      [articleIds],
    );
    for (const r of rows) {
      const list = map.get(r.article_id) ?? [];
      list.push({ id: r.id, slug: r.slug, name: r.name });
      map.set(r.article_id, list);
    }
    return map;
  }

  async deleteBySource(sourceId: string): Promise<number> {
    const { rows } = await this.db.query('DELETE FROM external_articles WHERE source_id = $1 RETURNING id', [sourceId]);
    return rows.length;
  }

  /** Retirada de una pieza: se borra y queda una lápida para que no vuelva a entrar. */
  async suppress(articleId: string, reason: string): Promise<boolean> {
    const { rows } = await this.db.query(
      `WITH gone AS (DELETE FROM external_articles WHERE id = $1 RETURNING source_id, external_id, original_url)
       INSERT INTO external_article_suppressions (source_id, external_id, original_url, reason)
       SELECT source_id, external_id, original_url, $2 FROM gone
       ON CONFLICT (source_id, external_id) DO UPDATE SET reason = EXCLUDED.reason
       RETURNING source_id`,
      [articleId, reason],
    );
    return rows.length > 0;
  }

  /** Borra lo que la política nueva ya no permite guardar. */
  async purgeFields(
    sourceId: string,
    purge: { excerpt: boolean; body: boolean; image: boolean; shortenExcerpt: boolean },
    maxExcerptChars: number,
  ): Promise<void> {
    const sets: string[] = [];
    if (purge.excerpt) sets.push('excerpt = NULL');
    else if (purge.shortenExcerpt) {
      const limit = Math.min(maxExcerptChars, SNIPPET_HARD_CAP);
      sets.push(`excerpt = CASE WHEN char_length(excerpt) > ${limit} THEN left(excerpt, ${Math.max(limit - 1, 0)}) || '…' ELSE excerpt END`);
    }
    if (purge.body) sets.push('body = NULL');
    if (purge.image) sets.push('image_url = NULL');
    if (sets.length === 0) return;
    await this.db.query(`UPDATE external_articles SET ${sets.join(', ')}, updated_at = now() WHERE source_id = $1`, [sourceId]);
  }

  /** Las piezas externas no son un archivo: se borran al pasar el plazo de retención de su fuente. */
  async purgeExpired(now: Date): Promise<number> {
    const { rows } = await this.db.query(
      `DELETE FROM external_articles a USING news_sources s
        WHERE s.id = a.source_id AND a.published_at < $1::timestamptz - make_interval(days => s.retention_days)
        RETURNING a.id`,
      [now],
    );
    return rows.length;
  }
}

function toPublicRow(r: Record<string, any>): PublicArticleRow {
  return {
    id: r.id,
    title: r.title,
    excerpt: r.excerpt,
    body: r.body,
    author: r.author,
    imageUrl: r.image_url,
    language: r.language,
    publishedAt: r.published_at,
    originalUrl: r.original_url,
    source: { slug: r.source_slug, name: r.source_name, homepageUrl: r.source_homepage },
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
  };
}

export class TeamRepo {
  constructor(private readonly db: Queryable) {}

  /** Nombre del equipo, su variante sin siglas societarias y los alias que cura la administración. */
  async allTerms(): Promise<TeamTerms[]> {
    const { rows } = await this.db.query<{ id: string; sport_id: string; name: string; aliases: string[] | null }>(
      `SELECT t.id, t.sport_id, t.name, array_remove(array_agg(a.alias), NULL) AS aliases
         FROM teams t LEFT JOIN team_aliases a ON a.team_id = t.id
        GROUP BY t.id, t.sport_id, t.name`,
    );
    return rows.map((r) => ({ teamId: r.id, sportId: r.sport_id, terms: [...nameVariants(r.name), ...(r.aliases ?? [])] }));
  }
}

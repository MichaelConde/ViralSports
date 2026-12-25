import type { Queryable } from '../../db/db.js';
import { decodeCursor, toPage, type Page } from '../../lib/pagination.js';
import type { TeamRef } from '../matches/match-repo.js';

export interface NewsCard {
  id: string;
  title: string;
  summary: string;
  coverImagePath: string | null;
  publishedAt: Date;
  team: TeamRef;
  authorName: string | null;
  source: { name: string; url: string } | null;
}

export interface NewsFull extends NewsCard {
  body: string;
  status: 'draft' | 'published';
  relatedTeams: TeamRef[];
  updatedAt: Date;
}

const CARD_SELECT = `
  SELECT n.id, n.title, n.summary, n.cover_image_path, n.published_at, n.status, n.body, n.updated_at,
         n.source_name, n.source_url,
         t.id AS team_id, t.name AS team_name, t.short_name AS team_short, t.slug AS team_slug,
         t.primary_color AS team_color, t.logo_path AS team_logo,
         CASE WHEN u.deleted_at IS NOT NULL THEN NULL ELSE u.display_name END AS author_name
    FROM news n
    JOIN teams t ON t.id = n.team_id
    LEFT JOIN users u ON u.id = n.author_id`;

interface CardRow {
  id: string;
  title: string;
  summary: string;
  cover_image_path: string | null;
  published_at: Date | null;
  status: 'draft' | 'published';
  body: string;
  updated_at: Date;
  source_name: string | null;
  source_url: string | null;
  team_id: string;
  team_name: string;
  team_short: string;
  team_slug: string;
  team_color: string;
  team_logo: string | null;
  author_name: string | null;
}

function toCard(r: CardRow): NewsCard {
  return {
    id: r.id,
    title: r.title,
    summary: r.summary,
    coverImagePath: r.cover_image_path,
    publishedAt: new Date(r.published_at ?? r.updated_at),
    team: {
      id: r.team_id,
      name: r.team_name,
      shortName: r.team_short,
      slug: r.team_slug,
      primaryColor: r.team_color,
      logoPath: r.team_logo,
    },
    authorName: r.author_name,
    source: r.source_name && r.source_url ? { name: r.source_name, url: r.source_url } : null,
  };
}

export interface NewsListFilter {
  teamIds?: string[];
  excludeTeamIds?: string[];
  excludeIds?: string[];
  cursor?: string;
  limit: number;
}

/** Noticias publicadas, más recientes primero, con paginación por clave. */
export async function listNews(q: Queryable, f: NewsListFilter): Promise<Page<NewsCard>> {
  const params: unknown[] = [];
  const where = [`n.status = 'published'`];
  if (f.teamIds?.length) {
    params.push(f.teamIds);
    where.push(`EXISTS (SELECT 1 FROM news_teams nt WHERE nt.news_id = n.id AND nt.team_id = ANY($${params.length}::uuid[]))`);
  }
  if (f.excludeTeamIds?.length) {
    params.push(f.excludeTeamIds);
    where.push(
      `NOT EXISTS (SELECT 1 FROM news_teams nt WHERE nt.news_id = n.id AND nt.team_id = ANY($${params.length}::uuid[]))`,
    );
  }
  if (f.excludeIds?.length) {
    params.push(f.excludeIds);
    where.push(`n.id <> ALL($${params.length}::uuid[])`);
  }
  const cursor = decodeCursor(f.cursor);
  if (cursor) {
    params.push(cursor.at, cursor.id);
    where.push(`(n.published_at, n.id) < ($${params.length - 1}::timestamptz, $${params.length}::uuid)`);
  }
  params.push(f.limit + 1);
  const { rows } = await q.query<CardRow>(
    `${CARD_SELECT} WHERE ${where.join(' AND ')} ORDER BY n.published_at DESC, n.id DESC LIMIT $${params.length}`,
    params,
  );
  return toPage(rows.map(toCard), f.limit, (c) => ({ at: c.publishedAt, id: c.id }));
}

export async function getNews(q: Queryable, id: string): Promise<NewsFull | null> {
  const { rows } = await q.query<CardRow>(`${CARD_SELECT} WHERE n.id = $1`, [id]);
  const r = rows[0];
  if (!r) return null;
  const { rows: related } = await q.query<{
    id: string;
    name: string;
    short_name: string;
    slug: string;
    primary_color: string;
    logo_path: string | null;
  }>(
    `SELECT t.id, t.name, t.short_name, t.slug, t.primary_color, t.logo_path
       FROM news_teams nt JOIN teams t ON t.id = nt.team_id
      WHERE nt.news_id = $1 AND NOT nt.is_primary ORDER BY t.name`,
    [id],
  );
  return {
    ...toCard(r),
    body: r.body,
    status: r.status,
    updatedAt: new Date(r.updated_at),
    relatedTeams: related.map((t) => ({
      id: t.id,
      name: t.name,
      shortName: t.short_name,
      slug: t.slug,
      primaryColor: t.primary_color,
      logoPath: t.logo_path,
    })),
  };
}

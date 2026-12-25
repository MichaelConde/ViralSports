import { createHash } from 'node:crypto';
import { XMLParser } from 'fast-xml-parser';
import type { ArticleDraft, NewsSource } from '../domain/types.js';
import { MAX_ITEMS_PER_POLL, type AdapterContext, type AdapterResult, type SourceAdapter } from './adapter.js';

const ARRAY_PATHS = new Set([
  'rss.channel.item',
  'rss.channel.item.category',
  'rss.channel.item.media:content',
  'rss.channel.item.media:thumbnail',
  'feed.entry',
  'feed.entry.link',
  'feed.entry.author',
]);

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
  processEntities: true,
  htmlEntities: false,
  isArray: (_name, jpath) => ARRAY_PATHS.has(String(jpath)),
});

export class FeedFormatError extends Error {
  override name = 'FeedFormatError';
}

/** Lee RSS 2.0 o Atom 1.0. Exportado para las pruebas de contrato con fixtures. */
export function parseFeed(xml: string): ArticleDraft[] {
  let doc: Record<string, any>;
  try {
    doc = parser.parse(xml);
  } catch (err) {
    throw new FeedFormatError('El feed no es XML válido', { cause: err });
  }
  if (doc.rss?.channel) return (doc.rss.channel.item ?? []).slice(0, MAX_ITEMS_PER_POLL).map(rssItem).filter(isDraft);
  if (doc.feed) {
    const lang = attr(doc.feed, 'xml:lang');
    return (doc.feed.entry ?? []).slice(0, MAX_ITEMS_PER_POLL).map((e: any) => atomEntry(e, lang)).filter(isDraft);
  }
  throw new FeedFormatError('Formato de feed no reconocido (se esperaba RSS 2.0 o Atom)');
}

function rssItem(item: any): ArticleDraft | null {
  const link = text(item.link);
  const title = text(item.title);
  if (!link || !title) return null;
  const guid = text(item.guid);
  const pubDate = text(item.pubDate) ?? text(item['dc:date']);
  return {
    externalId: guid || link || hashId(title, pubDate),
    url: link,
    title,
    // Algún medio (ESPN) escribe literalmente «null» cuando la pieza no trae resumen.
    excerptHtml: text(item.description) === 'null' ? null : text(item.description),
    bodyHtml: text(item['content:encoded']),
    author: text(item['dc:creator']) ?? cleanRssAuthor(text(item.author)),
    publishedAt: parseDate(pubDate),
    imageUrl: rssImage(item),
  };
}

function atomEntry(entry: any, feedLang: string | null): ArticleDraft | null {
  const links: any[] = entry.link ?? [];
  const alternate = links.find((l) => !attr(l, 'rel') || attr(l, 'rel') === 'alternate');
  const url = alternate ? attr(alternate, 'href') : null;
  const title = text(entry.title);
  if (!url || !title) return null;
  const enclosure = links.find((l) => attr(l, 'rel') === 'enclosure' && (attr(l, 'type') ?? '').startsWith('image/'));
  const authors: any[] = entry.author ?? [];
  return {
    externalId: text(entry.id) || url,
    url,
    title,
    excerptHtml: text(entry.summary),
    bodyHtml: text(entry.content),
    author: authors.map((a) => text(a.name)).filter(Boolean).join(', ') || null,
    publishedAt: parseDate(text(entry.published) ?? text(entry.updated)),
    imageUrl: enclosure ? attr(enclosure, 'href') : null,
    language: feedLang ? feedLang.slice(0, 2).toLowerCase() : null,
  };
}

function rssImage(item: any): string | null {
  const enclosure = item.enclosure;
  if (enclosure && (attr(enclosure, 'type') ?? '').startsWith('image/')) return attr(enclosure, 'url');
  for (const key of ['media:content', 'media:thumbnail']) {
    for (const m of (item[key] ?? []) as any[]) {
      const medium = attr(m, 'medium');
      if (key === 'media:thumbnail' || !medium || medium === 'image') {
        const url = attr(m, 'url');
        if (url) return url;
      }
    }
  }
  return null;
}

/** RSS 2.0 pide «correo (Nombre)» en <author>: se guarda el nombre, no el correo. */
function cleanRssAuthor(value: string | null): string | null {
  if (!value) return null;
  const inParens = value.match(/\(([^)]+)\)/);
  if (inParens?.[1]) return inParens[1].trim();
  return value.includes('@') ? null : value;
}

function text(node: unknown): string | null {
  if (node == null) return null;
  if (typeof node === 'string') return node.trim() || null;
  if (typeof node === 'number') return String(node);
  if (Array.isArray(node)) return text(node[0]);
  if (typeof node === 'object' && '#text' in (node as Record<string, unknown>)) {
    return text((node as Record<string, unknown>)['#text']);
  }
  return null;
}

function attr(node: unknown, name: string): string | null {
  if (!node || typeof node !== 'object') return null;
  const v = (node as Record<string, unknown>)[`@_${name}`];
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}

function parseDate(value: string | null): Date | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function hashId(title: string, date: string | null): string {
  return `sha1:${createHash('sha1').update(`${title}|${date ?? ''}`).digest('hex')}`;
}

function isDraft(d: ArticleDraft | null): d is ArticleDraft {
  return d !== null;
}

export class FeedAdapter implements SourceAdapter {
  readonly kind = 'feed' as const;

  async fetchLatest(source: NewsSource, ctx: AdapterContext): Promise<AdapterResult> {
    if (!source.endpointUrl) throw new Error('La fuente no tiene URL de feed');
    const res = await ctx.http.get(source.endpointUrl, {
      etag: source.etag,
      lastModified: source.lastModified,
      accept: 'application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.8',
      checkRobots: true,
    });
    if (res.status === 'not_modified') return res;
    return { status: 'ok', httpStatus: res.httpStatus, items: parseFeed(res.text), etag: res.etag, lastModified: res.lastModified };
  }
}

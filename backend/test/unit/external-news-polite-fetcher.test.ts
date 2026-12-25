import { describe, expect, it } from 'vitest';
import { FetchPolicyError, HttpStatusError } from '../../src/modules/external-news/fetch/errors.js';
import { PoliteFetcher } from '../../src/modules/external-news/fetch/polite-fetcher.js';
import { fakeFetch } from '../external-news-helpers.js';

const UA = 'ViralSportsBot/test (+https://example.invalid/bot)';
const FEED = 'https://medio.test/rss.xml';

function fetcher(routes: Parameters<typeof fakeFetch>[0], extra: Partial<ConstructorParameters<typeof PoliteFetcher>[0]> = {}) {
  const fake = fakeFetch(routes);
  let clock = 0;
  const sleeps: number[] = [];
  const http = new PoliteFetcher({
    userAgent: UA,
    blockedHosts: ['viralsportsnews.net'],
    fetchFn: fake.fn,
    now: () => clock,
    sleep: async (ms) => {
      sleeps.push(ms);
      clock += ms;
    },
    ...extra,
  });
  return { http, calls: fake.calls, sleeps };
}

describe('PoliteFetcher', () => {
  it('respeta un Disallow de robots.txt y no pide el feed', async () => {
    const { http, calls } = fetcher({
      'https://medio.test/robots.txt': () => new Response('User-agent: *\nDisallow: /rss.xml\n'),
      [FEED]: () => new Response('<rss/>'),
    });
    await expect(http.get(FEED, { checkRobots: true })).rejects.toBeInstanceOf(FetchPolicyError);
    expect(calls.map((c) => c.url)).toEqual(['https://medio.test/robots.txt']);
  });

  it('robots.txt ausente (404) permite leer; caído (5xx) no', async () => {
    const ok = fetcher({ [FEED]: () => new Response('<rss/>') });
    await expect(ok.http.get(FEED, { checkRobots: true })).resolves.toMatchObject({ status: 'ok' });

    const down = fetcher({ 'https://medio.test/robots.txt': () => new Response('', { status: 503 }) });
    await expect(down.http.get(FEED, { checkRobots: true })).rejects.toThrow(/robots/);
  });

  it('se identifica y usa GET condicional', async () => {
    const { http, calls } = fetcher({ [FEED]: () => new Response(null, { status: 304 }) });
    const res = await http.get(FEED, { checkRobots: false, etag: '"v1"', lastModified: 'Thu, 17 Dec 2026 10:00:00 GMT' });
    expect(res.status).toBe('not_modified');
    expect(calls[0]!.headers).toMatchObject({ 'user-agent': UA, 'if-none-match': '"v1"', 'if-modified-since': 'Thu, 17 Dec 2026 10:00:00 GMT' });
  });

  it('cachea robots.txt y espacia las peticiones al mismo host (incluido Crawl-delay)', async () => {
    const { http, calls, sleeps } = fetcher({
      'https://medio.test/robots.txt': () => new Response('User-agent: *\nCrawl-delay: 5\n'),
      [FEED]: () => new Response('<rss/>'),
    });
    await http.get(FEED, { checkRobots: true });
    await http.get(FEED, { checkRobots: true });
    expect(calls.filter((c) => c.url.endsWith('robots.txt'))).toHaveLength(1);
    expect(sleeps.some((ms) => ms >= 5000)).toBe(true);
    expect(http.requestsMade).toBe(3);
  });

  it('no llama a hosts bloqueados ni a esquemas raros', async () => {
    const { http, calls } = fetcher({});
    await expect(http.get('https://www.viralsportsnews.net/feed', { checkRobots: false })).rejects.toThrow(/bloqueado/);
    await expect(http.get('file:///etc/passwd', { checkRobots: false })).rejects.toThrow(/http/);
    expect(calls).toHaveLength(0);
  });

  it('corta respuestas demasiado grandes', async () => {
    const { http } = fetcher({ [FEED]: () => new Response('x'.repeat(2048)) }, { maxBytes: 1024 });
    await expect(http.get(FEED, { checkRobots: false })).rejects.toThrow(/demasiado grande/);
  });

  it('un 429 informa Retry-After y el error no contiene la clave', async () => {
    const { http } = fetcher({ 'https://api.test/*': () => new Response('', { status: 429, headers: { 'retry-after': '120' } }) });
    const err = await http.get('https://api.test/search?api-key=SECRETO', { checkRobots: false }).catch((e) => e);
    expect(err).toBeInstanceOf(HttpStatusError);
    expect(err.retryAfterS).toBe(120);
    expect(String(err.message)).not.toContain('SECRETO');
  });
});

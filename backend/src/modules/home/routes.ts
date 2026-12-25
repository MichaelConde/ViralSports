import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { parse } from '../../lib/validation.js';
import { latestExternalNews } from '../external-news/index.js';
import { listMatches } from '../matches/match-repo.js';
import { listNews } from '../news/news-repo.js';

/** Los equipos seguidos viven en el teléfono (también sin cuenta); la app los manda aquí. */
const HomeQuery = z.object({
  follow: z
    .string()
    .max(50 * 37)
    .optional()
    .transform((s) => (s ? [...new Set(s.split(',').filter(Boolean))] : []))
    .pipe(z.array(z.uuid()).max(50)),
});

export async function homeRoutes(app: FastifyInstance) {
  const { db, clock, config } = app.deps;
  const staleMs = config.LIVE_STALE_AFTER_SECONDS * 1000;

  // RF-06. Primero lo de los equipos seguidos; si no hay, lo más reciente.
  app.get('/home', async (req, reply) => {
    const { follow } = parse(HomeQuery, req.query);
    const now = clock.now();
    const hasFollows = follow.length > 0;
    const windowStart = new Date(now.getTime() - 24 * 3_600_000);
    const windowEnd = new Date(now.getTime() + 36 * 3_600_000);

    const followedNews = hasFollows ? (await listNews(db, { teamIds: follow, limit: 10 })).items : [];
    const commercialMode = config.APP_COMMERCIAL_MODE;
    const [latestNews, followedExternal, latestExternal, matches] = await Promise.all([
      listNews(db, { excludeIds: followedNews.map((n) => n.id), limit: hasFollows ? 10 : 20 }),
      hasFollows ? latestExternalNews(db, { teamIds: follow, limit: 10, commercialMode }) : Promise.resolve([]),
      latestExternalNews(db, { limit: 50, commercialMode }),
      hasFollows
        ? Promise.all(
            follow.slice(0, 20).map((teamId) =>
              listMatches(db, { teamId, from: windowStart, to: windowEnd, limit: 3 }, now, staleMs),
            ),
          ).then((lists) => dedupeById(lists.flat()).sort((a, b) => a.kickoffAt.getTime() - b.kickoffAt.getTime()))
        : // Sin equipos seguidos: lo que se juega ahora y, si no hay nada, lo siguiente del calendario.
          listMatches(db, { statuses: ['live'], limit: 10 }, now, staleMs).then((live) =>
            live.length ? live : listMatches(db, { statuses: ['scheduled'], from: now, to: windowEnd, limit: 6 }, now, staleMs),
          ),
    ]);

    reply.header('Cache-Control', 'public, max-age=15');
    return {
      followedNews,
      latestNews: latestNews.items,
      followedExternal,
      latestExternal: spreadBySource(latestExternal.filter((a) => !followedExternal.some((f) => f.id === a.id)), 10),
      matches,
    };
  });
}

/** Hasta `limit` piezas recientes, alternando fuentes: un medio que publica mucho no debe ocupar todo el inicio. */
function spreadBySource<T extends { source: { slug: string } }>(items: T[], limit: number): T[] {
  const bySource = new Map<string, T[]>();
  for (const i of items) bySource.set(i.source.slug, [...(bySource.get(i.source.slug) ?? []), i]);
  const queues = [...bySource.values()];
  const out: T[] = [];
  for (let turn = 0; out.length < limit && queues.some((q) => q.length > turn); turn++) {
    for (const q of queues) if (q[turn] && out.length < limit) out.push(q[turn]!);
  }
  return out;
}

function dedupeById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter((i) => (seen.has(i.id) ? false : (seen.add(i.id), true)));
}

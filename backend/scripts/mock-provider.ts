/**
 * Sustituto de football-data.org para ensayo y pruebas de carga (no gasta el cupo real).
 * Sirve el JSON de contrato con las fechas movidas a hoy y permite provocar cambios:
 *
 *   npm run mock:provider                         → http://localhost:4010/v4
 *   curl -X POST localhost:4010/__goal?id=900001&side=1   → gol del local
 *   curl -X POST localhost:4010/__fail?on=1                → el proveedor "cae" (RNF-04)
 *   curl localhost:4010/__calls                            → llamadas recibidas (RNF-05)
 */
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { FdMatch, FdMatchesResponse } from '../src/provider/football-data/types.js';

const PORT = Number(process.env.MOCK_PROVIDER_PORT ?? 4010);
// Con tsx este archivo está en scripts/; compilado, en dist/scripts/ (un nivel más).
const FIXTURES =
  ['../test/fixtures/', '../../test/fixtures/']
    .map((rel) => new URL(rel, import.meta.url))
    .find((url) => existsSync(url)) ?? new URL('../test/fixtures/', import.meta.url);
const fixture = (name: string) => readFileSync(new URL(name, FIXTURES), 'utf8');

const original = JSON.parse(fixture('football-data-matches.json')) as FdMatchesResponse;
const today = new Date().toISOString().slice(0, 10);
const now = Date.now();
// El partido en juego empezó hace 60 min; el programado empieza en 2 h; el del descanso, hace 50 min.
const offsets: Record<number, number> = { 900001: -60, 900002: 120, 900003: -50 };
const matches: FdMatch[] = original.matches.map((m) => ({
  ...m,
  utcDate: new Date(now + (offsets[m.id] ?? 0) * 60_000).toISOString().replace(/\.\d{3}Z$/, 'Z'),
}));
const standings = fixture('football-data-standings.json');

let failing = false;
let calls = 0;

const DEMO_FEED_ETAG = `"demo-${now}"`;
/** Feed RSS inventado: titulares y extractos ficticios, fechas relativas a ahora. */
function demoFeed(): string {
  const item = (id: number, title: string, summary: string, author: string, minutesAgo: number) => `
    <item>
      <title>${title}</title>
      <link>https://diario-ejemplo.test/deportes/feed-${id}?utm_source=rss</link>
      <guid isPermaLink="false">feed-${id}</guid>
      <pubDate>${new Date(now - minutesAgo * 60_000).toUTCString()}</pubDate>
      <dc:creator>${author}</dc:creator>
      <description><![CDATA[<p>${summary}</p>]]></description>
      <content:encoded><![CDATA[<p>Cuerpo completo que la política «snippet» no guarda.</p>]]></content:encoded>
    </item>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>Diario Ejemplo (ficticio)</title>
    <link>https://diario-ejemplo.test/deportes</link>
    <description>Feed simulado para desarrollo</description>${item(1, 'Atlético Ribera y Montaña CF empatan en un derbi intenso', 'Los dos equipos se repartieron los puntos tras un partido con ocasiones en ambas áreas.', 'Ana Ruiz', 30)}${item(2, 'Los Toros de Denver fichan a un base veterano', 'El jugador llega con experiencia en tres ligas distintas.', 'Marta Gil', 90)}
  </channel>
</rss>`;
}

createServer((req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);
  const json = (status: number, body: unknown) => {
    res.writeHead(status, { 'Content-Type': 'application/json', 'X-Requests-Available-Minute': '9' });
    res.end(JSON.stringify(body));
  };

  if (url.pathname === '/__goal' && req.method === 'POST') {
    const m = matches.find((x) => String(x.id) === url.searchParams.get('id'));
    if (!m) return json(404, { error: 'partido no encontrado' });
    const side = url.searchParams.get('side') === '2' ? 'away' : 'home';
    m.score.fullTime[side] = (m.score.fullTime[side] ?? 0) + 1;
    m.minute = typeof m.minute === 'number' ? m.minute + 1 : 1;
    return json(200, { id: m.id, score: m.score.fullTime });
  }
  if (url.pathname === '/__fail' && req.method === 'POST') {
    failing = url.searchParams.get('on') === '1';
    return json(200, { failing });
  }
  if (url.pathname === '/__calls') return json(200, { calls });

  // Medio externo FICTICIO para ensayar la ingesta (la semilla apunta aquí su fuente «Diario Ejemplo»).
  if (url.pathname === '/robots.txt') {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    return res.end('User-agent: *\nAllow: /feeds/\nDisallow: /\n');
  }
  if (url.pathname === '/feeds/diario-ejemplo.xml') {
    if (req.headers['if-none-match'] === DEMO_FEED_ETAG) {
      res.writeHead(304);
      return res.end();
    }
    res.writeHead(200, { 'Content-Type': 'application/rss+xml; charset=utf-8', ETag: DEMO_FEED_ETAG });
    return res.end(demoFeed());
  }

  calls++;
  if (!req.headers['x-auth-token']) return json(403, { message: 'Falta X-Auth-Token' });
  if (failing) return json(503, { message: 'Servicio no disponible (simulado)' });
  if (url.pathname === '/v4/matches') {
    return json(200, { filters: { dateFrom: today, dateTo: today }, resultSet: { count: matches.length }, matches });
  }
  if (/^\/v4\/competitions\/[A-Z0-9]+\/standings$/.test(url.pathname)) {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(standings);
  }
  json(404, { message: 'No simulado' });
}).listen(PORT, () => console.log(`Proveedor simulado en http://localhost:${PORT}/v4`));

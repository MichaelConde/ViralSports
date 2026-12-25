/**
 * Compara en directo OpenLigaDB y football-data.org en la Premier: apunta la hora a la que cada fuente enseña cada cambio.
 * Solo lee; no toca ninguna base. Si el backend local está encendido, apunta también cuándo llega el cambio a nuestra API.
 *
 *   node --env-file=.env --import tsx scripts/compare-live.ts <día> <desde ISO> <hasta ISO> <salida.jsonl>
 */
import { appendFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { loadConfig } from '../src/config.js';
import { normalizeSearch } from '../src/lib/text.js';
import { nameVariants } from '../src/modules/external-news/domain/team-matcher.js';
import { FootballDataClient } from '../src/provider/football-data/client.js';
import { OpenLigaClient } from '../src/provider/openligadb/client.js';
import { seasonOf } from '../src/provider/openligadb/mapper.js';
import type { DbQuota } from '../src/provider/quota.js';

const [day, from, to, out] = process.argv.slice(2);
if (!day || !from || !to || !out || [day, from, to].some((d) => Number.isNaN(Date.parse(d)))) {
  console.error('Uso: compare-live.ts <AAAA-MM-DD> <desde ISO> <hasta ISO> <salida.jsonl>');
  process.exit(1);
}
const config = loadConfig();
if (!config.FOOTBALL_DATA_TOKEN) throw new Error('Falta FOOTBALL_DATA_TOKEN en .env');
const clock = { now: () => new Date() };
// Una vuelta por minuto: muy por debajo de los límites, sin necesidad de guardar el cupo en una base.
const quota = { reserve: async () => 0, complete: async () => {} } as unknown as DbQuota;
const fd = new FootballDataClient(config.FOOTBALL_DATA_BASE_URL, config.FOOTBALL_DATA_TOKEN, quota, clock);
const ol = new OpenLigaClient(config.OPENLIGADB_BASE_URL, config.NEWS_USER_AGENT, quota, clock);

/** Mismo partido en todas las fuentes: el nombre del local sin siglas. */
const key = (home: string) => normalizeSearch(nameVariants(home).at(-1) ?? home).replace(/^manchester united.*/, 'manchester united');
type Snapshot = Map<string, object>;
type OlMatch = {
  matchDateTimeUTC: string;
  matchIsFinished: boolean;
  lastUpdateDateTime: string;
  group: { groupOrderID: number };
  team1: { teamName: string };
  goals: { scoreTeam1: number; scoreTeam2: number; matchMinute: number | null }[];
  matchResults: { resultTypeKind: string; pointsTeam1: number; pointsTeam2: number }[];
};

let round: number | undefined;
async function openLiga(): Promise<Snapshot> {
  const season = seasonOf(new Date(day!));
  const raw = (round === undefined ? await ol.season('pl', season) : await ol.round('pl', season, round)) as OlMatch[];
  const today = raw.filter((m) => m.matchDateTimeUTC.startsWith(day!));
  round ??= today[0]?.group.groupOrderID;
  return new Map(
    today.map((m) => [
      key(m.team1.teamName),
      {
        final: m.matchIsFinished,
        goles: m.goals.map((g) => `${g.scoreTeam1}-${g.scoreTeam2} (${g.matchMinute ?? '?'}')`),
        resultados: m.matchResults.map((r) => `${r.resultTypeKind} ${r.pointsTeam1}-${r.pointsTeam2}`),
        editado: m.lastUpdateDateTime,
      },
    ]),
  );
}

async function footballData(): Promise<Snapshot> {
  const next = new Date(Date.parse(day!) + 86_400_000).toISOString().slice(0, 10);
  const { matches } = await fd.matches({ competitions: ['PL'], dateFrom: day!, dateTo: next });
  return new Map(
    matches
      .filter((m) => m.utcDate.startsWith(day!))
      .map((m) => [key(m.homeTeam.name ?? ''), { estado: m.status, marcador: `${m.score.fullTime.home ?? '-'}-${m.score.fullTime.away ?? '-'}` }]),
  );
}

async function ownApi(): Promise<Snapshot> {
  const url = `http://127.0.0.1:${config.PORT}/v1/matches?from=${day}T00:00:00Z&to=${day}T23:59:59Z`;
  const res = await fetch(url, { signal: AbortSignal.timeout(5000) }).catch(() => null);
  if (!res?.ok) throw new Error('backend local apagado o sin responder'); // se apunta y se sigue con las otras fuentes
  const { items } = (await res.json()) as {
    items: { competition: { name: string } | null; team1: { name: string }; status: string; score1: number | null; score2: number | null; stale: boolean }[];
  };
  return new Map(
    items
      .filter((m) => m.competition?.name === 'Premier League')
      .map((m) => [key(m.team1.name), { estado: m.status, marcador: `${m.score1 ?? '-'}-${m.score2 ?? '-'}`, viejo: m.stale }]),
  );
}

const last = new Map<string, string>();
function record(source: string, match: string, value: object) {
  const text = JSON.stringify(value);
  if (last.get(`${source}|${match}`) === text) return;
  last.set(`${source}|${match}`, text);
  const line = JSON.stringify({ visto: new Date().toISOString(), fuente: source, partido: match, ...value });
  appendFileSync(out!, `${line}\n`);
  console.log(line);
}

const sources = { openligadb: openLiga, 'football-data': footballData, 'nuestra-api': ownApi };
// Esperas cortas: si el ordenador se suspende, al despertar se sigue por la hora real.
while (Date.now() < Date.parse(from)) await sleep(Math.min(60_000, Date.parse(from) - Date.now()));
do {
  const started = Date.now();
  await Promise.all(
    Object.entries(sources).map(async ([name, read]) => {
      try {
        for (const [match, value] of await read()) record(name, match, value);
        record(name, '*', { lectura: 'ok' });
      } catch (err) {
        record(name, '*', { lectura: String(err).slice(0, 200) });
      }
    }),
  );
  await sleep(Math.max(0, Math.min(60_000 - (Date.now() - started), Date.parse(to) - Date.now())));
} while (Date.now() < Date.parse(to));
console.log('Fin de la comparación');

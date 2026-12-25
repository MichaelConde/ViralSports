import type { Db } from '../db/db.js';
import { needsLivePolling, type MatchStatus } from '../domain/match.js';
import type { OpenLigaClient } from '../provider/openligadb/client.js';
import { mapOpenLigaMatches, mapOpenLigaTable, seasonOf } from '../provider/openligadb/mapper.js';
import { activeCompetitions, ingestMatches, ingestStandings, markLiveMatchesStale, OL } from './football-ingest.js';

const SEASON_EVERY_MS = 12 * 3_600_000;
const TABLE_EVERY_MS = 6 * 3_600_000;

export interface OpenLigaReport {
  live: 'skipped' | 'ok' | 'failed';
  maintenance: string[];
}

interface Round {
  changed: string;
  raw: unknown;
}

/**
 * Marcadores de OpenLigaDB. Como pide su uso justo, durante los partidos se pregunta por jornada «¿ha cambiado
 * algo?» una vez por tick y solo se baja entera si cambió; fuera de los partidos bastan unas consultas al día.
 */
export class OpenLigaStep {
  private readonly rounds = new Map<string, Round>();
  /** Jornada de cada partido, para saber qué pedir en directo. */
  private readonly roundOf = new Map<string, number>();

  constructor(
    private readonly db: Db,
    private readonly client: OpenLigaClient,
    private readonly job: (name: string, now: Date, err: unknown) => Promise<void>,
    private readonly warn: (obj: object, msg: string) => void,
    private readonly jobsPerTick = 4,
  ) {}

  async run(now: Date): Promise<OpenLigaReport> {
    const leagues = [...(await activeCompetitions(this.db, OL)).keys()];
    if (!leagues.length) return { live: 'skipped', maintenance: [] };
    const maintenance = await this.maintenance(leagues, now);
    return { live: await this.live(leagues, now), maintenance };
  }

  private async live(leagues: string[], now: Date): Promise<OpenLigaReport['live']> {
    const { rows } = await this.db.query<{ provider_ref: string; code: string; status: MatchStatus; kickoff_at: Date }>(
      `SELECT m.provider_ref, c.provider_code AS code, m.status, m.kickoff_at
         FROM matches m JOIN competitions c ON c.id = m.competition_id
        WHERE m.provider = $1 AND c.provider_code = ANY($2::text[])
          AND (m.status = 'live' OR (m.status = 'scheduled'
               AND m.kickoff_at BETWEEN $3::timestamptz - interval '3 hours' AND $3::timestamptz + interval '5 minutes'))`,
      [OL, leagues, now],
    );
    const wanted = new Map<string, { league: string; round: number }>();
    for (const r of rows) {
      if (!needsLivePolling(r.status, new Date(r.kickoff_at), now)) continue;
      const round = this.roundOf.get(r.provider_ref);
      if (round !== undefined) wanted.set(`${r.code}:${round}`, { league: r.code, round });
    }
    if (!wanted.size) return 'skipped';
    const season = seasonOf(now);
    try {
      for (const [key, { league, round }] of wanted) {
        const changed = await this.client.lastChange(league, season, round);
        let cached = this.rounds.get(key);
        if (!cached || cached.changed !== changed) {
          cached = { changed, raw: await this.client.round(league, season, round) };
          this.rounds.set(key, cached);
        }
        // Aunque nada cambie se vuelve a guardar: el paso a «en juego» depende de la hora y así se reconfirma el dato.
        await this.store(cached.raw, league, now);
      }
      await this.job('openligadb:live', now, null);
      return 'ok';
    } catch (err) {
      await markLiveMatchesStale(this.db, OL);
      await this.job('openligadb:live', now, err);
      this.warn({ err: String(err) }, 'OpenLigaDB no responde: se sirve el último dato');
      return 'failed';
    }
  }

  private async maintenance(leagues: string[], now: Date): Promise<string[]> {
    const { rows } = await this.db.query<{ name: string; last_run_at: Date | null }>(
      `SELECT name, last_run_at FROM worker_jobs WHERE name LIKE 'openligadb:%'`,
    );
    const last = new Map(rows.map((r) => [r.name, r.last_run_at ? new Date(r.last_run_at).getTime() : 0]));
    const due = (name: string, every: number) => now.getTime() - (last.get(name) ?? 0) >= every;
    const season = seasonOf(now);
    const jobs: { name: string; run: () => Promise<void> }[] = [];
    for (const league of leagues) {
      const name = `openligadb:season:${league}`;
      // Tras un reinicio no se sabe la jornada de cada partido: se vuelve a leer la temporada.
      if (due(name, SEASON_EVERY_MS) || !this.seen.has(league)) {
        jobs.push({ name, run: async () => this.store(await this.client.season(league, season), league, now) });
      }
    }
    for (const league of leagues) {
      const name = `openligadb:table:${league}`;
      if (!due(name, TABLE_EVERY_MS)) continue;
      jobs.push({
        name,
        run: async () => {
          const table = mapOpenLigaTable(await this.client.table(league, season));
          await ingestStandings(this.db, league, `${season}-${season + 1}`, table, now, OL);
        },
      });
    }
    const done: string[] = [];
    for (const job of jobs.slice(0, this.jobsPerTick)) {
      try {
        await job.run();
        await this.job(job.name, now, null);
        done.push(job.name);
      } catch (err) {
        await this.job(job.name, now, err);
        this.warn({ job: job.name, err: String(err) }, 'tarea de OpenLigaDB fallida');
        break; // si está caído no se insiste con las demás
      }
    }
    return done;
  }

  private readonly seen = new Set<string>();

  private async store(raw: unknown, league: string, now: Date): Promise<void> {
    const { matches, discarded } = mapOpenLigaMatches(raw, league, now);
    if (discarded) this.warn({ league, discarded }, 'partidos de OpenLigaDB descartados por contrato');
    for (const m of matches) this.roundOf.set(m.providerRef, m.round);
    this.seen.add(league);
    await ingestMatches(this.db, matches, now, OL);
  }
}

import type { Db } from '../db/db.js';
import { needsLivePolling } from '../domain/match.js';
import type { Clock } from '../lib/clock.js';
import type { IngestService } from '../modules/external-news/ingest/ingest-service.js';
import type { FootballDataClient } from '../provider/football-data/client.js';
import { hasConfirmedKickoff, mapMatch, mapStandings, ProviderContractError, type NormalizedMatch } from '../provider/football-data/mapper.js';
import { QuotaExceededError } from '../provider/quota.js';
import type { OpenLigaClient } from '../provider/openligadb/client.js';
import { OpenLigaStep, type OpenLigaReport } from './openliga-step.js';
import { activeCompetitions, FD, ingestMatches, ingestStandings, markLiveMatchesStale } from './football-ingest.js';

export interface WorkerLogger {
  info(obj: object, msg?: string): void;
  warn(obj: object, msg?: string): void;
  error(obj: object, msg?: string): void;
}

export interface WorkerOptions {
  db: Db;
  clock: Clock;
  log: WorkerLogger;
  football: FootballDataClient | null; // null = sin clave configurada: no se consulta nada
  /** Marcadores abiertos sin clave (OpenLigaDB). Ausente = no se consulta. */
  openLiga?: OpenLigaClient | null;
  /** Medios externos (ADR-002). null = no se consulta ningún medio. */
  news: IngestService | null;
  newsPerTick: number;
  retentionEveryMs?: number;
  maintenancePerTick?: number;
  fixturesEveryMs?: number;
  standingsEveryMs?: number;
  seasonEveryMs?: number;
}

export interface TickReport {
  liveCall: 'skipped' | 'ok' | 'failed';
  maintenance: string[];
  openLiga: OpenLigaReport | null;
  feeds: { id: string; status: string; inserted: number }[];
  purgedExternal: number | null;
}

const DAY = 86_400_000;
const isoDate = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Un tick por minuto (como mucho):
 *  1. Marcador en vivo: UNA petición, solo si hay partidos en juego o a punto de empezar.
 *  2. Mantenimiento (calendario, clasificaciones, temporada entera): como mucho 2 peticiones por tick.
 *  3. Medios externos: unas pocas fuentes cuyo intervalo haya vencido.
 * Peor caso: 3 peticiones/minuto a football-data.org, con un tope duro de 10 en `DbQuota`.
 */
export class Worker {
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  private readonly openLiga: OpenLigaStep | null;

  constructor(private readonly o: WorkerOptions) {
    this.openLiga = o.openLiga
      ? new OpenLigaStep(
          o.db,
          o.openLiga,
          (name, now, err) => this.recordJob(name, now, err),
          (obj, msg) => o.log.warn(obj, msg),
        )
      : null;
  }

  async tick(): Promise<TickReport> {
    const report: TickReport = { liveCall: 'skipped', maintenance: [], openLiga: null, feeds: [], purgedExternal: null };
    if (this.o.football) {
      report.liveCall = await this.liveStep(this.o.football);
      report.maintenance = await this.maintenanceStep(this.o.football);
    }
    if (this.openLiga) report.openLiga = await this.openLiga.run(this.o.clock.now());
    report.feeds = await this.feedsStep();
    report.purgedExternal = await this.retentionStep();
    return report;
  }

  private async liveStep(client: FootballDataClient): Promise<TickReport['liveCall']> {
    const now = this.o.clock.now();
    const comps = await activeCompetitions(this.o.db);
    if (comps.size === 0) return 'skipped';
    const { rows } = await this.o.db.query<{ kickoff_at: Date; status: 'scheduled' | 'live' }>(
      `SELECT m.kickoff_at, m.status FROM matches m
         JOIN competitions c ON c.id = m.competition_id AND c.active
        WHERE m.provider = $1
          AND (m.status = 'live' OR (m.status = 'scheduled' AND m.kickoff_at BETWEEN $2::timestamptz - interval '3 hours' AND $2::timestamptz + interval '5 minutes'))`,
      [FD, now],
    );
    const tracked = rows.filter((r) => needsLivePolling(r.status, new Date(r.kickoff_at), now));
    if (tracked.length === 0) return 'skipped'; // sin partidos en juego no se gasta cupo

    const times = tracked.map((r) => new Date(r.kickoff_at).getTime());
    const dateFrom = isoDate(new Date(Math.min(...times)));
    const dateTo = isoDate(new Date(Math.max(...times) + DAY)); // margen por si dateTo fuera exclusivo
    try {
      const res = await client.matches({ competitions: [...comps.keys()], dateFrom, dateTo });
      const result = await ingestMatches(this.o.db, this.mapAll(res.matches), now);
      await this.recordJob('live', now, null);
      this.o.log.info({ job: 'live', ...result, tracked: tracked.length }, 'marcadores actualizados');
      return 'ok';
    } catch (err) {
      const stale = await markLiveMatchesStale(this.o.db);
      await this.recordJob('live', now, err);
      this.o.log.warn({ job: 'live', err: describe(err), markedStale: stale }, 'fallo del proveedor: se sirve el último dato');
      return 'failed';
    }
  }

  private async maintenanceStep(client: FootballDataClient): Promise<string[]> {
    const now = this.o.clock.now();
    const comps = [...(await activeCompetitions(this.o.db)).keys()];
    if (!comps.length) return [];
    const { rows } = await this.o.db.query<{ name: string; last_run_at: Date | null }>('SELECT name, last_run_at FROM worker_jobs');
    const lastRun = new Map(rows.map((r) => [r.name, r.last_run_at ? new Date(r.last_run_at).getTime() : 0]));
    const due = (name: string, every: number) => now.getTime() - (lastRun.get(name) ?? 0) >= every;

    const jobs: { name: string; run: () => Promise<void> }[] = [];
    if (due('fixtures', this.o.fixturesEveryMs ?? 6 * 3_600_000)) {
      jobs.push({
        name: 'fixtures',
        run: async () => {
          const res = await client.matches({
            competitions: comps,
            dateFrom: isoDate(new Date(now.getTime() - DAY)),
            dateTo: isoDate(new Date(now.getTime() + 7 * DAY)),
          });
          await ingestMatches(this.o.db, this.mapAll(res.matches), now);
        },
      });
    }
    for (const code of comps) {
      const name = `standings:${code}`;
      if (!due(name, this.o.standingsEveryMs ?? 12 * 3_600_000)) continue;
      jobs.push({
        name,
        run: async () => {
          const { season, rows: table } = mapStandings(await client.standings(code));
          await ingestStandings(this.o.db, code, season, table, now);
        },
      });
    }

    // Con la semana próxima no basta: en un parón la liga quedaría vacía, sin últimos resultados ni próximo partido.
    for (const code of comps) {
      const name = `season:${code}`;
      if (!due(name, this.o.seasonEveryMs ?? DAY)) continue;
      jobs.push({
        name,
        run: async () => {
          const res = await client.season(code);
          await ingestMatches(this.o.db, this.mapAll(res.matches), now);
        },
      });
    }

    const done: string[] = [];
    for (const job of jobs.slice(0, this.o.maintenancePerTick ?? 2)) {
      try {
        await job.run();
        await this.recordJob(job.name, now, null);
        done.push(job.name);
      } catch (err) {
        await this.recordJob(job.name, now, err);
        this.o.log.warn({ job: job.name, err: describe(err) }, 'tarea de mantenimiento fallida');
        if (err instanceof QuotaExceededError) break;
      }
    }
    return done;
  }

  /** Fuentes cuyo intervalo venció (≥ 5 min cada una, RNF-16). La app lee la base, nunca al medio. */
  private async feedsStep(): Promise<TickReport['feeds']> {
    if (!this.o.news || this.o.newsPerTick <= 0) return [];
    const polls = await this.o.news.pollDue(this.o.newsPerTick);
    for (const p of polls) {
      if (p.outcome === 'error' || p.outcome === 'skipped') {
        this.o.log.warn({ job: 'feeds', source: p.sourceId, outcome: p.outcome, err: p.message }, 'fuente externa sin leer');
      }
    }
    return polls.map((p) => ({ id: p.sourceId, status: p.outcome, inserted: p.itemsNew }));
  }

  /** Las piezas externas caducan según la retención de su fuente: una pasada al día. */
  private async retentionStep(): Promise<number | null> {
    if (!this.o.news) return null;
    const now = this.o.clock.now();
    const { rows } = await this.o.db.query<{ last_run_at: Date | null }>(
      "SELECT last_run_at FROM worker_jobs WHERE name = 'external-retention'",
    );
    const last = rows[0]?.last_run_at ? new Date(rows[0].last_run_at).getTime() : 0;
    if (now.getTime() - last < (this.o.retentionEveryMs ?? DAY)) return null;
    try {
      const purged = await this.o.news.purgeExpired();
      await this.recordJob('external-retention', now, null);
      return purged;
    } catch (err) {
      await this.recordJob('external-retention', now, err);
      this.o.log.warn({ job: 'external-retention', err: describe(err) }, 'retención de medios externos fallida');
      return null;
    }
  }

  /** Un partido con datos rotos no tumba al resto: se registra y se salta. */
  private mapAll(raw: unknown[]): NormalizedMatch[] {
    const out: NormalizedMatch[] = [];
    for (const m of raw) {
      try {
        const match = m as Parameters<typeof mapMatch>[0];
        if (!hasConfirmedKickoff(match)) continue; // llegará cuando se fije la hora
        out.push(mapMatch(match));
      } catch (err) {
        if (!(err instanceof ProviderContractError)) throw err;
        this.o.log.warn({ err: err.message }, 'partido descartado por contrato');
      }
    }
    return out;
  }

  private async recordJob(name: string, now: Date, err: unknown) {
    await this.o.db.query(
      `INSERT INTO worker_jobs (name, last_run_at, last_success_at, last_error) VALUES ($1, $2, $3, $4)
       ON CONFLICT (name) DO UPDATE SET last_run_at = EXCLUDED.last_run_at,
         last_success_at = COALESCE(EXCLUDED.last_success_at, worker_jobs.last_success_at),
         last_error = EXCLUDED.last_error`,
      [name, now, err ? null : now, err ? describe(err) : null],
    );
  }

  start(intervalMs: number) {
    const loop = async () => {
      if (this.running) return;
      this.running = true;
      try {
        await this.tick();
      } catch (err) {
        this.o.log.error({ err: describe(err) }, 'tick del worker fallido');
      } finally {
        this.running = false;
      }
    };
    void loop();
    this.timer = setInterval(() => void loop(), intervalMs);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}

/** Mensaje de error sin cabeceras ni cuerpo de la petición: nunca puede arrastrar la clave. */
function describe(err: unknown): string {
  if (err instanceof Error) return `${err.name}: ${err.message}`.slice(0, 300);
  return String(err).slice(0, 300);
}

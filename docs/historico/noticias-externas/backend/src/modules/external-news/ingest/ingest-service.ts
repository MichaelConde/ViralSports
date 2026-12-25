import type { Db } from '../../../db/db.js';
import type { SourceAdapter } from '../adapters/adapter.js';
import { activationProblems, applyPolicy, type DraftRejection } from '../domain/policy.js';
import { TeamMatcher } from '../domain/team-matcher.js';
import { redactSecretsInText } from '../domain/text.js';
import type { NewsSource, SourceKind } from '../domain/types.js';
import { HttpStatusError } from '../fetch/errors.js';
import type { PoliteFetcher } from '../fetch/polite-fetcher.js';
import { ArticleRepo, TeamRepo } from '../repo/article-repo.js';
import { SourceRepo, type PollLogEntry } from '../repo/source-repo.js';

export interface IngestDeps {
  db: Db;
  adapters: Map<SourceKind, SourceAdapter>;
  http: PoliteFetcher;
  secret: (envName: string) => string | undefined;
  blockedHosts: readonly string[];
  commercialMode: boolean;
  now?: () => Date;
}

export class TooSoonError extends Error {
  constructor(readonly retryAt: Date) {
    super(`Esta fuente se consultó hace poco. Próxima consulta permitida: ${retryAt.toISOString()}`);
    this.name = 'TooSoonError';
  }
}

const MAX_BACKOFF_S = 6 * 3600;

/**
 * Ingesta de noticias externas. Una consulta por fuente y por intervalo, sea cual sea el número
 * de usuarios: la app lee la base propia, nunca al medio.
 */
export class IngestService {
  private readonly sources: SourceRepo;
  private readonly articles: ArticleRepo;
  private readonly teams: TeamRepo;
  private readonly now: () => Date;

  constructor(private readonly deps: IngestDeps) {
    this.sources = new SourceRepo(deps.db);
    this.articles = new ArticleRepo(deps.db);
    this.teams = new TeamRepo(deps.db);
    this.now = deps.now ?? (() => new Date());
  }

  /** Consulta, de una en una, las fuentes activas a las que les toca. */
  async pollDue(): Promise<PollLogEntry[]> {
    const due = await this.sources.dueForPoll(this.now());
    const results: PollLogEntry[] = [];
    for (const source of due) results.push(await this.pollSource(source));
    return results;
  }

  /** Consulta manual desde el panel. Respeta el intervalo mínimo de la fuente. */
  async pollNow(sourceId: string): Promise<PollLogEntry> {
    const source = await this.sources.get(sourceId);
    if (!source) throw new Error('Fuente no encontrada');
    const now = this.now();
    if (source.lastPolledAt) {
      const retryAt = new Date(source.lastPolledAt.getTime() + source.minPollIntervalS * 1000);
      if (retryAt > now) throw new TooSoonError(retryAt);
    }
    return this.pollSource(source);
  }

  async purgeExpired(): Promise<number> {
    return this.articles.purgeExpired(this.now());
  }

  private async pollSource(source: NewsSource): Promise<PollLogEntry> {
    const startedAt = this.now();
    const requestsBefore = this.deps.http.requestsMade;
    const entry: PollLogEntry = {
      sourceId: source.id,
      startedAt,
      durationMs: 0,
      outcome: 'ok',
      httpStatus: null,
      requestsMade: 0,
      itemsSeen: 0,
      itemsNew: 0,
      itemsUpdated: 0,
      message: null,
    };
    const finish = async (patch: Partial<PollLogEntry>): Promise<PollLogEntry> => {
      Object.assign(entry, patch, {
        durationMs: Math.max(0, this.now().getTime() - startedAt.getTime()),
        requestsMade: this.deps.http.requestsMade - requestsBefore,
      });
      await this.sources.logPoll(entry);
      return entry;
    };

    const problems = activationProblems(source, { blockedHosts: this.deps.blockedHosts, commercialMode: this.deps.commercialMode });
    const adapter = this.deps.adapters.get(source.kind);
    if (problems.length > 0 || !adapter) {
      const message = adapter ? problems.join(' ') : `No hay adaptador para el tipo ${source.kind}`;
      await this.sources.postpone(source.id, addSeconds(startedAt, 3600), message);
      return finish({ outcome: 'skipped', message });
    }

    let result;
    try {
      result = await adapter.fetchLatest(source, { http: this.deps.http, secret: this.deps.secret });
    } catch (err) {
      const message = redactSecretsInText(err instanceof Error ? err.message : String(err));
      const retryAfter = err instanceof HttpStatusError ? err.retryAfterS : null;
      const backoff = Math.min(source.minPollIntervalS * 2 ** (source.consecutiveFailures + 1), MAX_BACKOFF_S);
      const nextPollAt = addSeconds(startedAt, Math.max(retryAfter ?? 0, backoff));
      await this.sources.recordFailure(source.id, { now: startedAt, nextPollAt, error: message });
      return finish({ outcome: 'error', httpStatus: err instanceof HttpStatusError ? err.status : null, message });
    }

    const nextPollAt = addSeconds(startedAt, source.minPollIntervalS);
    if (result.status === 'not_modified') {
      await this.sources.recordSuccess(source.id, { now: startedAt, nextPollAt, etag: null, lastModified: null });
      return finish({ outcome: 'not_modified', httpStatus: 304 });
    }

    const suppressed = await this.articles.suppressedIds(source.id);
    const matcher = new TeamMatcher(await this.teams.allTerms());
    const rejected = new Map<DraftRejection | 'retirada', number>();
    let itemsNew = 0;
    let itemsUpdated = 0;

    for (const draft of result.items) {
      if (suppressed.has(draft.externalId)) {
        rejected.set('retirada', (rejected.get('retirada') ?? 0) + 1);
        continue;
      }
      const applied = applyPolicy(draft, source, { blockedHosts: this.deps.blockedHosts, commercialMode: this.deps.commercialMode, now: startedAt });
      if (!applied.ok) {
        rejected.set(applied.reason, (rejected.get(applied.reason) ?? 0) + 1);
        continue;
      }
      const saved = await this.articles.upsert(source.id, applied.fields);
      if (!saved) continue;
      if (saved.inserted) itemsNew += 1;
      else itemsUpdated += 1;
      await this.articles.tagTeams(saved.id, matcher.match(applied.fields.title, applied.fields.excerpt));
    }

    await this.sources.recordSuccess(source.id, { now: startedAt, nextPollAt, etag: result.etag, lastModified: result.lastModified });
    const message = rejected.size ? `Descartadas: ${[...rejected].map(([k, v]) => `${k}=${v}`).join(', ')}` : null;
    return finish({ outcome: 'ok', httpStatus: result.httpStatus, itemsSeen: result.items.length, itemsNew, itemsUpdated, message });
  }
}

function addSeconds(d: Date, s: number): Date {
  return new Date(d.getTime() + s * 1000);
}

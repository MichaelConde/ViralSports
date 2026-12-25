import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { buildApp } from '../src/app.js';
import { CapturingMailer } from '../src/auth/mailer.js';
import { createSession } from '../src/auth/sessions.js';
import { testConfig, type Config } from '../src/config.js';
import { migrate } from '../src/db/migrate.js';
import { PgliteDb } from '../src/db/pglite-db.js';
import { FakeClock } from '../src/lib/clock.js';
import { hashPassword } from '../src/lib/crypto.js';
import { normalizeSearch, slugify } from '../src/lib/text.js';
import { createNewsIngest, type NewsIngestOverrides } from '../src/modules/external-news/index.js';
import { getMatchView } from '../src/modules/matches/match-repo.js';
import { MatchBus } from '../src/realtime/match-bus.js';

export const PASSWORD = 'clave-de-prueba-123';

/** API completa contra un Postgres desechable (PGlite en memoria). */
export async function createTestContext(overrides: Partial<Config> = {}, extras: { news?: NewsIngestOverrides } = {}) {
  const config = testConfig({ UPLOAD_DIR: mkdtempSync(path.join(tmpdir(), 'vs-uploads-')), ...overrides });
  const db = await PgliteDb.create();
  await migrate(db);
  const clock = new FakeClock();
  const mailer = new CapturingMailer();
  const staleMs = config.LIVE_STALE_AFTER_SECONDS * 1000;
  const bus = new MatchBus(db, (id) => getMatchView(db, id, clock.now(), staleMs));
  await bus.start();
  // Por defecto ningún medio externo es alcanzable: las pruebas que lo necesitan inyectan su fetch.
  const newsIngest = createNewsIngest(config, db, clock, {
    secret: () => undefined,
    ...extras.news,
    fetcher: { fetchFn: async () => new Response('', { status: 404 }), sleep: async () => {}, now: () => clock.now().getTime(), ...extras.news?.fetcher },
  });
  const app = await buildApp({ config, db, clock, mailer, bus, newsIngest }, { logger: false });
  await app.ready();

  let seq = 0;
  const factory = {
    async user(opts: { admin?: boolean; name?: string } = {}) {
      seq++;
      const displayName = opts.name ?? `persona${seq}`;
      const email = `${displayName.toLowerCase()}@ejemplo.test`;
      const { rows } = await db.query<{ id: string }>(
        `INSERT INTO users (email, password_hash, display_name, role, created_at) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [email, await hashPassword(PASSWORD, 1024), displayName, opts.admin ? 'admin' : 'user', clock.now()],
      );
      const id = rows[0]!.id;
      const token = await createSession(db, id, 30, clock.now());
      return { id, email, displayName, token, auth: { authorization: `Bearer ${token}` } };
    },
    async team(name: string, sportId = 'futbol', extra: { provider?: string; providerRef?: string } = {}) {
      const { rows } = await db.query<{ id: string }>(
        `INSERT INTO teams (sport_id, name, short_name, slug, search_name, provider, provider_ref)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [sportId, name, name.split(' ')[0], slugify(name), normalizeSearch(name), extra.provider ?? null, extra.providerRef ?? null],
      );
      return rows[0]!.id;
    },
    async editor(teamIds: string[], name?: string) {
      const u = await factory.user({ name });
      for (const t of teamIds) await db.query('INSERT INTO team_editors (team_id, user_id) VALUES ($1, $2)', [t, u.id]);
      return u;
    },
    async competition(name: string, code: string | null = null, sportId = 'futbol') {
      const { rows } = await db.query<{ id: string }>(
        `INSERT INTO competitions (sport_id, name, slug, provider, provider_code) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [sportId, name, slugify(name), code ? 'football-data' : null, code],
      );
      return rows[0]!.id;
    },
    async match(team1: string, team2: string, opts: { status?: string; kickoffAt?: Date; source?: string; provider?: string; providerRef?: string; competitionId?: string } = {}) {
      const { rows } = await db.query<{ id: string }>(
        `INSERT INTO matches (sport_id, competition_id, team1_id, team2_id, home_side, kickoff_at, status, score1, score2, source,
                              provider, provider_ref, updated_at)
         VALUES ('futbol', $1, $2, $3, 1, $4, $5, $6, $6, $7, $8, $9, $10) RETURNING id`,
        [
          opts.competitionId ?? null,
          team1,
          team2,
          opts.kickoffAt ?? clock.now(),
          opts.status ?? 'scheduled',
          opts.status === 'live' || opts.status === 'finished' ? 0 : null,
          opts.source ?? 'editor',
          opts.provider ?? null,
          opts.providerRef ?? null,
          clock.now(),
        ],
      );
      return rows[0]!.id;
    },
  };

  return {
    app,
    db,
    clock,
    mailer,
    bus,
    newsIngest,
    config,
    factory,
    async close() {
      await app.close();
      await bus.stop();
      await db.close();
    },
  };
}

export type TestContext = Awaited<ReturnType<typeof createTestContext>>;

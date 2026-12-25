-- ViralSports · esquema inicial (fase 1)
-- Todas las fechas se guardan como timestamptz (UTC). La app las muestra en hora local.

-- ───────────────────────── Catálogo deportivo ─────────────────────────
CREATE TABLE sports (
  id          text PRIMARY KEY,                -- slug estable: 'futbol', 'baloncesto'…
  name        text NOT NULL,
  live_source text,                            -- informativo: 'football-data' o NULL (editorial)
  sort_order  int  NOT NULL DEFAULT 100
);

CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         text,                          -- NULL tras anonimizar
  password_hash text,                          -- NULL tras anonimizar
  display_name  text NOT NULL,
  role          text NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz
);
CREATE UNIQUE INDEX users_email_uq ON users (lower(email)) WHERE email IS NOT NULL;
CREATE UNIQUE INDEX users_display_name_uq ON users (lower(display_name)) WHERE deleted_at IS NULL;

CREATE TABLE sessions (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  token_hash   text NOT NULL UNIQUE,           -- sha256 del token opaco; el token nunca se guarda
  created_at   timestamptz NOT NULL DEFAULT now(),
  expires_at   timestamptz NOT NULL,
  last_used_at timestamptz NOT NULL DEFAULT now(),
  revoked_at   timestamptz
);
CREATE INDEX sessions_user_idx ON sessions (user_id);

CREATE TABLE password_resets (
  token_hash text PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  used_at    timestamptz
);

CREATE TABLE competitions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sport_id      text NOT NULL REFERENCES sports (id),
  name          text NOT NULL,
  slug          text NOT NULL UNIQUE,
  provider      text,                          -- 'football-data' o NULL (editorial)
  provider_code text,                          -- p. ej. 'PD' (LaLiga) en football-data.org
  active        boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_code)
);

CREATE TABLE teams (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sport_id      text NOT NULL REFERENCES sports (id),
  name          text NOT NULL,
  short_name    text NOT NULL,
  slug          text NOT NULL UNIQUE,
  search_name   text NOT NULL,                 -- minúsculas y sin tildes, para buscar
  city          text,
  country       text,
  primary_color text NOT NULL DEFAULT '#0C1F3A' CHECK (primary_color ~ '^#[0-9A-Fa-f]{6}$'),
  logo_path     text CHECK (logo_path IS NULL OR logo_path LIKE '/media/%'),
  provider      text,
  provider_ref  text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_ref)
);
CREATE INDEX teams_sport_idx ON teams (sport_id, name);

CREATE TABLE team_editors (
  team_id    uuid NOT NULL REFERENCES teams (id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  granted_by uuid REFERENCES users (id) ON DELETE SET NULL,
  granted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (team_id, user_id)
);
CREATE INDEX team_editors_user_idx ON team_editors (user_id);

-- ───────────────────────── Plantilla y estadísticas ─────────────────────────
CREATE TABLE players (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id      uuid NOT NULL REFERENCES teams (id) ON DELETE CASCADE,
  name         text NOT NULL,
  position     text,
  shirt_number int CHECK (shirt_number BETWEEN 0 AND 999),
  nationality  text,
  birth_date   date,
  active       boolean NOT NULL DEFAULT true,
  updated_by   uuid REFERENCES users (id) ON DELETE SET NULL,
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX players_team_idx ON players (team_id) WHERE active;

CREATE TABLE team_standings (
  team_id        uuid NOT NULL REFERENCES teams (id) ON DELETE CASCADE,
  competition_id uuid NOT NULL REFERENCES competitions (id) ON DELETE CASCADE,
  season         text NOT NULL,
  position       int,
  played         int NOT NULL DEFAULT 0,
  won            int NOT NULL DEFAULT 0,
  drawn          int NOT NULL DEFAULT 0,
  lost           int NOT NULL DEFAULT 0,
  points_for     int NOT NULL DEFAULT 0,
  points_against int NOT NULL DEFAULT 0,
  points         int,
  form           text,
  source         text NOT NULL CHECK (source IN ('provider', 'editor')),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (team_id, competition_id, season)
);

-- ───────────────────────── Noticias propias ─────────────────────────
CREATE TABLE news (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id          uuid NOT NULL REFERENCES teams (id) ON DELETE CASCADE, -- equipo principal (permiso)
  author_id        uuid REFERENCES users (id) ON DELETE SET NULL,
  title            text NOT NULL CHECK (char_length(title) BETWEEN 5 AND 160),
  summary          text NOT NULL CHECK (char_length(summary) <= 300),
  body             text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 20000),
  cover_image_path text CHECK (cover_image_path IS NULL OR cover_image_path LIKE '/media/%'),
  -- Nota propia basada en información de otro medio: se cita y se enlaza, nunca se copia.
  source_name      text,
  source_url       text CHECK (source_url IS NULL OR source_url ~ '^https?://'),
  status           text NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published')),
  published_at     timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CHECK ((source_name IS NULL) = (source_url IS NULL))
);
CREATE INDEX news_published_idx ON news (published_at DESC, id DESC) WHERE status = 'published';

-- Todos los equipos de la noticia, incluido el principal.
CREATE TABLE news_teams (
  news_id    uuid NOT NULL REFERENCES news (id) ON DELETE CASCADE,
  team_id    uuid NOT NULL REFERENCES teams (id) ON DELETE CASCADE,
  is_primary boolean NOT NULL DEFAULT false,
  PRIMARY KEY (news_id, team_id)
);
CREATE INDEX news_teams_team_idx ON news_teams (team_id, news_id);

-- ───────────────────────── Partidos (modelo canónico) ─────────────────────────
CREATE TABLE matches (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sport_id            text NOT NULL REFERENCES sports (id),
  competition_id      uuid REFERENCES competitions (id) ON DELETE SET NULL,
  team1_id            uuid NOT NULL REFERENCES teams (id),   -- participantes en orden de lectura
  team2_id            uuid NOT NULL REFERENCES teams (id),
  home_side           smallint CHECK (home_side IN (1, 2)),  -- NULL = campo neutral
  kickoff_at          timestamptz NOT NULL,
  status              text NOT NULL CHECK (status IN ('scheduled', 'live', 'finished', 'postponed', 'cancelled')),
  score1              int CHECK (score1 >= 0),
  score2              int CHECK (score2 >= 0),
  detail              jsonb,                                   -- bloque por deporte (minuto, goles…)
  source              text NOT NULL CHECK (source IN ('provider', 'editor')),
  stale               boolean NOT NULL DEFAULT false,          -- el worker no pudo confirmar el dato
  updated_at          timestamptz NOT NULL DEFAULT now(),      -- última confirmación del dato
  provider            text,
  provider_ref        text,
  provider_state      jsonb,                                   -- último dato normalizado del proveedor
  provider_fetched_at timestamptz,
  override_active     boolean NOT NULL DEFAULT false,          -- corrección del editor gana al proveedor
  override_by         uuid REFERENCES users (id) ON DELETE SET NULL,
  override_at         timestamptz,
  created_by          uuid REFERENCES users (id) ON DELETE SET NULL,
  created_at          timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_ref),
  CHECK (team1_id <> team2_id)
);
CREATE INDEX matches_kickoff_idx ON matches (kickoff_at);
CREATE INDEX matches_team1_idx ON matches (team1_id, kickoff_at);
CREATE INDEX matches_team2_idx ON matches (team2_id, kickoff_at);
CREATE INDEX matches_live_idx ON matches (provider) WHERE status = 'live';

-- ───────────────────────── Foros ─────────────────────────
CREATE TABLE forum_threads (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id      uuid NOT NULL REFERENCES teams (id) ON DELETE CASCADE,
  author_id    uuid REFERENCES users (id) ON DELETE SET NULL,
  title        text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 140),
  pinned       boolean NOT NULL DEFAULT false,
  hidden       boolean NOT NULL DEFAULT false,
  hidden_by    uuid REFERENCES users (id) ON DELETE SET NULL,
  hidden_at    timestamptz,
  post_count   int NOT NULL DEFAULT 0,
  last_post_at timestamptz NOT NULL DEFAULT now(),
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX forum_threads_team_idx ON forum_threads (team_id, pinned DESC, last_post_at DESC, id DESC);

CREATE TABLE forum_posts (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id  uuid NOT NULL REFERENCES forum_threads (id) ON DELETE CASCADE,
  team_id    uuid NOT NULL REFERENCES teams (id) ON DELETE CASCADE, -- denormalizado: permisos y cola
  author_id  uuid REFERENCES users (id) ON DELETE SET NULL,
  body       text CHECK (body IS NULL OR char_length(body) BETWEEN 1 AND 5000), -- texto plano; NULL si su autor lo borró
  hidden     boolean NOT NULL DEFAULT false,
  hidden_by  uuid REFERENCES users (id) ON DELETE SET NULL,
  hidden_at  timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  edited_at  timestamptz,
  deleted_at timestamptz
);
CREATE INDEX forum_posts_thread_idx ON forum_posts (thread_id, created_at, id);
CREATE INDEX forum_posts_author_idx ON forum_posts (author_id, created_at DESC);

CREATE TABLE forum_reports (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id     uuid NOT NULL REFERENCES forum_posts (id) ON DELETE CASCADE,
  team_id     uuid NOT NULL REFERENCES teams (id) ON DELETE CASCADE,
  reporter_id uuid REFERENCES users (id) ON DELETE SET NULL,
  reason      text NOT NULL CHECK (reason IN ('spam', 'ofensivo', 'acoso', 'otro')),
  note        text CHECK (note IS NULL OR char_length(note) <= 500),
  created_at  timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  resolved_by uuid REFERENCES users (id) ON DELETE SET NULL,
  resolution  text CHECK (resolution IN ('hidden', 'dismissed')),
  UNIQUE (post_id, reporter_id)
);
CREATE INDEX forum_reports_open_idx ON forum_reports (team_id, created_at) WHERE resolved_at IS NULL;

-- ───────────────────────── Medios externos (agregador con atribución) ─────────────────────────
-- Cada fuente declara qué permite su licencia. Por defecto: titular + extracto del propio feed + enlace.
CREATE TABLE news_sources (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name              text NOT NULL,
  homepage_url      text NOT NULL CHECK (homepage_url ~ '^https?://'),
  feed_url          text NOT NULL UNIQUE CHECK (feed_url ~ '^https?://'),
  adapter           text NOT NULL DEFAULT 'rss' CHECK (adapter IN ('rss')),
  content_policy    text NOT NULL DEFAULT 'excerpt' CHECK (content_policy IN ('link_only', 'excerpt', 'full_text')),
  license_note      text NOT NULL CHECK (char_length(license_note) BETWEEN 5 AND 500),
  max_excerpt_chars int NOT NULL DEFAULT 280 CHECK (max_excerpt_chars BETWEEN 0 AND 600),
  allow_images      boolean NOT NULL DEFAULT false,
  sport_id          text REFERENCES sports (id),
  poll_minutes      int NOT NULL DEFAULT 30 CHECK (poll_minutes >= 15),
  active            boolean NOT NULL DEFAULT true,
  etag              text,
  last_modified     text,
  last_fetched_at   timestamptz,
  last_success_at   timestamptz,
  last_error        text,
  created_by        uuid REFERENCES users (id) ON DELETE SET NULL,
  created_at        timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE external_articles (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id    uuid NOT NULL REFERENCES news_sources (id) ON DELETE CASCADE,
  guid         text NOT NULL,
  url          text NOT NULL CHECK (url ~ '^https?://'),
  title        text NOT NULL,
  excerpt      text,          -- ya recortado según la política de la fuente
  body         text,          -- solo si la fuente es 'full_text' (licencia que lo permite)
  author       text,
  image_url    text,          -- solo si la fuente permite imágenes
  published_at timestamptz NOT NULL,
  fetched_at   timestamptz NOT NULL DEFAULT now(),
  hidden       boolean NOT NULL DEFAULT false,
  UNIQUE (source_id, guid)
);
CREATE INDEX external_articles_published_idx ON external_articles (published_at DESC, id DESC) WHERE NOT hidden;

CREATE TABLE external_article_teams (
  article_id uuid NOT NULL REFERENCES external_articles (id) ON DELETE CASCADE,
  team_id    uuid NOT NULL REFERENCES teams (id) ON DELETE CASCADE,
  PRIMARY KEY (article_id, team_id)
);
CREATE INDEX external_article_teams_team_idx ON external_article_teams (team_id, article_id);

-- ───────────────────────── Operación ─────────────────────────
-- Cada llamada saliente al proveedor deja una fila: es el contador de RNF-05 y el limitador.
CREATE TABLE provider_calls (
  id        bigserial PRIMARY KEY,
  provider  text NOT NULL,
  endpoint  text NOT NULL,
  status    int,
  ok        boolean,
  called_at timestamptz NOT NULL
);
CREATE INDEX provider_calls_window_idx ON provider_calls (provider, called_at DESC);

CREATE TABLE worker_jobs (
  name            text PRIMARY KEY,
  last_run_at     timestamptz,
  last_success_at timestamptz,
  last_error      text
);

CREATE TABLE audit_log (
  id          bigserial PRIMARY KEY,
  actor_id    uuid REFERENCES users (id) ON DELETE SET NULL,
  action      text NOT NULL,
  target_type text NOT NULL,
  target_id   text NOT NULL,
  team_id     uuid,
  meta        jsonb,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_log_team_idx ON audit_log (team_id, created_at DESC);

CREATE TABLE client_errors (
  id          bigserial PRIMARY KEY,
  platform    text NOT NULL,
  app_version text NOT NULL,
  message     text NOT NULL,
  stack       text,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Deportes de partida. Solo el fútbol tiene fuente automática en la fase 1.
INSERT INTO sports (id, name, live_source, sort_order) VALUES
  ('futbol',            'Fútbol',            'football-data', 10),
  ('baloncesto',        'Baloncesto',        NULL,            20),
  ('futbol-americano',  'Fútbol americano',  NULL,            30),
  ('beisbol',           'Béisbol',           NULL,            40),
  ('hockey-hielo',      'Hockey sobre hielo', NULL,           50),
  ('tenis',             'Tenis',             NULL,            60),
  ('motor',             'Motor',             NULL,            70);

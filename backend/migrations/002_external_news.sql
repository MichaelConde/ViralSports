-- Noticias de medios externos con licencia y retiradas (docs/ADR-002-noticias-externas.md).
-- Sustituye las tablas de medios externos de 001: la regla central pasa a ser que lo que se guarda y se
-- sirve depende de la licencia de cada fuente, y que ninguna fuente se activa sin revisar sus términos.
-- No había datos en producción, así que las tablas antiguas se eliminan sin copiar su contenido.

DROP TABLE IF EXISTS external_article_teams;
DROP TABLE IF EXISTS external_articles;
DROP TABLE IF EXISTS news_sources;

-- Alias para etiquetar piezas externas con equipos («Ribera», «Atlético Ribera»).
CREATE TABLE team_aliases (
  team_id uuid NOT NULL REFERENCES teams (id) ON DELETE CASCADE,
  alias   text NOT NULL CHECK (char_length(alias) BETWEEN 3 AND 60),
  PRIMARY KEY (team_id, alias)
);

CREATE TABLE news_sources (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug                   text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]{2,60}$'),
  name                   text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 120),
  homepage_url           text NOT NULL CHECK (homepage_url ~ '^https?://'),
  kind                   text NOT NULL CHECK (kind IN ('feed', 'guardian')),
  endpoint_url           text CHECK (endpoint_url IS NULL OR endpoint_url ~ '^https?://'),
  adapter_config         jsonb NOT NULL DEFAULT '{}'::jsonb,
  -- Nombre de la variable de entorno que tiene la clave. La clave nunca entra en la base (RNF-08).
  api_key_env            text CHECK (api_key_env IS NULL OR api_key_env ~ '^[A-Z][A-Z0-9_]{2,60}$'),
  language               text NOT NULL DEFAULT 'es' CHECK (language ~ '^[a-z]{2}$'),

  -- Política de uso: qué se puede guardar y mostrar.
  content_policy         text NOT NULL DEFAULT 'link_only' CHECK (content_policy IN ('link_only', 'snippet', 'full_text')),
  max_excerpt_chars      integer NOT NULL DEFAULT 200 CHECK (max_excerpt_chars BETWEEN 0 AND 300),
  image_policy           text NOT NULL DEFAULT 'none' CHECK (image_policy IN ('none', 'licensed')),
  modifications_allowed  boolean NOT NULL DEFAULT false,
  commercial_use_allowed boolean NOT NULL DEFAULT false,
  license_name           text,
  license_url            text CHECK (license_url IS NULL OR license_url ~ '^https?://'),
  terms_url              text CHECK (terms_url IS NULL OR terms_url ~ '^https?://'),
  terms_reviewed_at      timestamptz,
  terms_notes            text,
  attribution_template   text NOT NULL DEFAULT 'Fuente: {source}' CHECK (attribution_template LIKE '%{source}%'),
  retention_days         integer NOT NULL DEFAULT 30 CHECK (retention_days BETWEEN 1 AND 365),
  min_poll_interval_s    integer NOT NULL DEFAULT 900 CHECK (min_poll_interval_s >= 300),

  enabled                boolean NOT NULL DEFAULT false,
  disabled_reason        text,

  -- Estado de la ingesta.
  etag                   text,
  last_modified          text,
  last_polled_at         timestamptz,
  last_success_at        timestamptz,
  next_poll_at           timestamptz,
  consecutive_failures   integer NOT NULL DEFAULT 0,
  last_error             text,

  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now(),

  -- La base rechaza activar una fuente sin términos revisados, aunque falle la validación de la API.
  CONSTRAINT enabled_requires_terms_review
    CHECK (NOT enabled OR (terms_reviewed_at IS NOT NULL AND terms_url IS NOT NULL)),
  CONSTRAINT full_text_requires_license
    CHECK (content_policy <> 'full_text' OR (license_name IS NOT NULL AND license_url IS NOT NULL)),
  CONSTRAINT licensed_images_require_license
    CHECK (image_policy <> 'licensed' OR license_url IS NOT NULL),
  CONSTRAINT feed_requires_endpoint
    CHECK (kind <> 'feed' OR endpoint_url IS NOT NULL)
);

CREATE TABLE external_articles (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id    uuid NOT NULL REFERENCES news_sources (id) ON DELETE CASCADE,
  external_id  text NOT NULL,
  original_url text NOT NULL CHECK (original_url ~ '^https?://'),
  title        text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 400),
  excerpt      text,  -- texto plano, nunca HTML; como mucho 300 caracteres (RNF-15)
  body         text,  -- solo con content_policy = 'full_text'
  author       text,
  image_url    text CHECK (image_url IS NULL OR image_url ~ '^https://'),
  language     text,
  published_at timestamptz NOT NULL,
  fetched_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_id, external_id)
);
CREATE INDEX external_articles_feed_idx   ON external_articles (published_at DESC, id DESC);
CREATE INDEX external_articles_source_idx ON external_articles (source_id, published_at DESC);

CREATE TABLE external_article_teams (
  article_id uuid NOT NULL REFERENCES external_articles (id) ON DELETE CASCADE,
  team_id    uuid NOT NULL REFERENCES teams (id) ON DELETE CASCADE,
  PRIMARY KEY (article_id, team_id)
);
CREATE INDEX external_article_teams_team_idx ON external_article_teams (team_id, article_id);

-- Retirada a petición del medio: la pieza se borra y no vuelve a entrar en la siguiente consulta.
CREATE TABLE external_article_suppressions (
  source_id    uuid NOT NULL REFERENCES news_sources (id) ON DELETE CASCADE,
  external_id  text NOT NULL,
  original_url text NOT NULL,
  reason       text NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (source_id, external_id)
);

-- Una fila por consulta al origen: evidencia de cupo (RNF-16) y de errores.
CREATE TABLE news_source_polls (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id      uuid NOT NULL REFERENCES news_sources (id) ON DELETE CASCADE,
  started_at     timestamptz NOT NULL,
  duration_ms    integer NOT NULL,
  outcome        text NOT NULL CHECK (outcome IN ('ok', 'not_modified', 'error', 'skipped')),
  http_status    integer,
  requests_made  integer NOT NULL DEFAULT 0,
  items_seen     integer NOT NULL DEFAULT 0,
  items_new      integer NOT NULL DEFAULT 0,
  items_updated  integer NOT NULL DEFAULT 0,
  message        text
);
CREATE INDEX news_source_polls_source_idx ON news_source_polls (source_id, started_at DESC);

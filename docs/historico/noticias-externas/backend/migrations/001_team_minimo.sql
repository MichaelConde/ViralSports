-- Tabla mínima de equipos para que el módulo funcione de forma aislada.
-- En la API completa esta tabla pertenece al módulo de equipos; si ya existe, esta migración no la toca.
CREATE TABLE IF NOT EXISTS team (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug       text NOT NULL UNIQUE,
  name       text NOT NULL,
  sport      text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Alias para etiquetar noticias externas con equipos ("Barça", "FC Barcelona", "Barcelona").
CREATE TABLE IF NOT EXISTS team_alias (
  team_id uuid NOT NULL REFERENCES team(id) ON DELETE CASCADE,
  alias   text NOT NULL CHECK (char_length(alias) >= 3),
  PRIMARY KEY (team_id, alias)
);

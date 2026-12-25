-- Datos reales: un mismo equipo puede venir de varios proveedores (OpenLigaDB usa incluso dos números para
-- el mismo club según la liga). Esta tabla une todas esas referencias con el equipo de nuestro catálogo.
CREATE TABLE team_provider_refs (
  provider     text NOT NULL CHECK (provider IN ('football-data', 'openligadb')),
  provider_ref text NOT NULL,
  team_id      uuid NOT NULL REFERENCES teams (id) ON DELETE CASCADE,
  PRIMARY KEY (provider, provider_ref)
);
CREATE INDEX team_provider_refs_team_idx ON team_provider_refs (team_id);

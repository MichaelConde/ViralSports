/**
 * De dónde sale cada marcador y con qué condiciones. Viaja con cada partido: la app enseña siempre el origen.
 * Los textos cumplen lo que pide cada proveedor (football-data.org, cláusula 7.1; OpenLigaDB, ODbL 1.0).
 */
export interface DataSource {
  id: string;
  name: string;
  /** Texto de atribución, tal cual se muestra. */
  text: string;
  url: string;
  licenseName: string | null;
  licenseUrl: string | null;
}

const DATA_SOURCES: Record<string, DataSource> = {
  'football-data': {
    id: 'football-data',
    name: 'Football-Data.org',
    text: 'Football data provided by the Football-Data.org API',
    url: 'https://www.football-data.org',
    licenseName: null,
    licenseUrl: null,
  },
  openligadb: {
    id: 'openligadb',
    name: 'OpenLigaDB',
    text: 'Datos de OpenLigaDB (www.openligadb.de), con licencia ODbL 1.0',
    url: 'https://www.openligadb.de',
    licenseName: 'ODbL 1.0',
    licenseUrl: 'https://opendatacommons.org/licenses/odbl/1-0/',
  },
};

export function dataSourceOf(provider: string | null): DataSource | null {
  return provider ? (DATA_SOURCES[provider] ?? null) : null;
}

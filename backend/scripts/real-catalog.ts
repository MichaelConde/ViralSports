/**
 * Catálogo de equipos reales más seguidos. Solo hechos (nombre, ciudad, país) y un color de avatar aproximado:
 * ni escudos ni logotipos, que son marcas y no están cubiertos por ninguna licencia que tengamos.
 *
 * `alias`: cómo los llaman las noticias en inglés y en español. Se evitan apodos que son palabras corrientes
 * («Heat», «Magic») porque etiquetarían noticias ajenas. `ol`: números del club en OpenLigaDB (a veces dos).
 * `fd`: su número en football-data.org. Quien juegue en ligas de los dos proveedores debe llevar ambos: así no se duplica.
 */
export interface RealTeam {
  sport: string;
  name: string;
  short: string;
  city: string;
  country: string;
  color: string;
  alias?: string[];
  ol?: number[];
  fd?: number;
}

type Row = [name: string, short: string, city: string, country: string, color: string, alias?: string[], ol?: number[], fd?: number];
const of = (sport: string, rows: Row[]): RealTeam[] =>
  rows.map(([name, short, city, country, color, alias, ol, fd]) => ({ sport, name, short, city, country, color, alias, ol, fd }));

const US = 'Estados Unidos';
const UK = 'Inglaterra';

export const REAL_TEAMS: RealTeam[] = [
  ...of('futbol', [
    ['Real Madrid', 'Real Madrid', 'Madrid', 'España', '#3C3C8C', ['Real Madrid CF'], [1133], 86],
    ['FC Barcelona', 'Barcelona', 'Barcelona', 'España', '#A50044', ['Barça'], [356], 81],
    ['Atlético de Madrid', 'Atlético', 'Madrid', 'España', '#CB3524', ['Atletico Madrid', 'Club Atlético de Madrid', 'Atlético'], [4241, 2549], 78],
    ['Villarreal CF', 'Villarreal', 'Villarreal', 'España', '#8A7500', undefined, [382], 94],
    ['Real Betis', 'Betis', 'Sevilla', 'España', '#0B7A3B', ['Real Betis Balompié', 'Betis'], [1804], 90],
    ['Real Sociedad', 'R. Sociedad', 'San Sebastián', 'España', '#0067B1', ['Real Sociedad de Fútbol'], [1275], 92],
    ['Sevilla FC', 'Sevilla', 'Sevilla', 'España', '#C8102E', undefined, undefined, 559],
    // Tampoco «Athletic» a secas: «The Athletic» es un periódico muy citado.
    ['Athletic de Bilbao', 'Athletic', 'Bilbao', 'España', '#C8102E', ['Athletic Club', 'Athletic Bilbao'], undefined, 77],
    ['Valencia CF', 'Valencia', 'Valencia', 'España', '#B35A00', undefined, undefined, 95],
    ['Celta de Vigo', 'Celta', 'Vigo', 'España', '#2F6FA3', ['RC Celta de Vigo', 'Celta Vigo', 'RC Celta'], [2175], 558],
    ['Manchester United', 'Man United', 'Mánchester', UK, '#C70101', ['Manchester United FC', 'Man United', 'Man Utd'], [2556]],
    ['Manchester City', 'Man City', 'Mánchester', UK, '#3A7CA5', ['Manchester City FC', 'Man City'], [4244]],
    ['Liverpool', 'Liverpool', 'Liverpool', UK, '#C8102E', ['Liverpool FC'], [370]],
    ['Arsenal', 'Arsenal', 'Londres', UK, '#DB0007', ['Arsenal FC'], [2617]],
    ['Chelsea', 'Chelsea', 'Londres', UK, '#034694', ['Chelsea FC'], [364]],
    ['Tottenham Hotspur', 'Tottenham', 'Londres', UK, '#132257', ['Tottenham Hotspur FC', 'Tottenham', 'Spurs'], [452]],
    ['Newcastle United', 'Newcastle', 'Newcastle', UK, '#2B2B2B', ['Newcastle United FC', 'Newcastle'], [1075]],
    ['Aston Villa', 'Aston Villa', 'Birmingham', UK, '#670E36', ['Aston Villa FC'], [438]],
    ['Sunderland', 'Sunderland', 'Sunderland', UK, '#C8102E', ['Sunderland AFC'], [8794, 546]],
    ['Bayern de Múnich', 'Bayern', 'Múnich', 'Alemania', '#DC052D', ['FC Bayern München', 'Bayern Munich', 'Bayern'], [40]],
    ['Borussia Dortmund', 'Dortmund', 'Dortmund', 'Alemania', '#8A7500', ['Dortmund', 'BVB'], [7]],
    ['Bayer Leverkusen', 'Leverkusen', 'Leverkusen', 'Alemania', '#C8102E', ['Bayer 04 Leverkusen', 'Leverkusen'], [6]],
    ['RB Leipzig', 'Leipzig', 'Leipzig', 'Alemania', '#C8102E', ['Leipzig'], [1635]],
    ['Paris Saint-Germain', 'PSG', 'París', 'Francia', '#004170', ['Paris Saint-Germain FC', 'Paris Saint Germain', 'PSG'], [2281], 524],
    ['Olympique de Marsella', 'Marsella', 'Marsella', 'Francia', '#1F7FA8', ['Olympique de Marseille', 'Marseille', 'Marsella'], [2557], 516],
    // Sin alias «Lens» ni «Como»: son palabras corrientes y etiquetarían noticias ajenas.
    ['RC Lens', 'Lens', 'Lens', 'Francia', '#C8102E', ['Racing Club de Lens'], [5962], 546],
    ['Lille OSC', 'Lille', 'Lille', 'Francia', '#B3122A', ['Lille'], [1204], 521],
    ['Olympique de Lyon', 'Lyon', 'Lyon', 'Francia', '#14387F', ['Olympique Lyonnais', 'Olympique Lyon', 'Lyon'], [1819], 523],
    ['Stade Rennais', 'Rennes', 'Rennes', 'Francia', '#B0120A', ['Stade Rennais FC 1901', 'Stade Rennes', 'Rennes'], [4639], 529],
    ['Como 1907', 'Como', 'Como', 'Italia', '#1B4F9C', undefined, [8787], 7397],
    ['Juventus', 'Juventus', 'Turín', 'Italia', '#2B2B2B', ['Juventus FC', 'Juve'], [369], 109],
    ['Inter de Milán', 'Inter', 'Milán', 'Italia', '#0057B8', ['FC Internazionale Milano', 'Inter Milan', 'Internazionale'], [733], 108],
    ['AC Milan', 'Milan', 'Milán', 'Italia', '#B00020', ['Milan'], [441], 98],
    ['Nápoles', 'Nápoles', 'Nápoles', 'Italia', '#0B72B5', ['SSC Napoli', 'Napoli'], [2331], 113],
    ['AS Roma', 'Roma', 'Roma', 'Italia', '#8E1F2F', ['Roma'], [378], 100],
    ['Ajax', 'Ajax', 'Ámsterdam', 'Países Bajos', '#C8102E', ['AFC Ajax', 'Ajax Amsterdam']],
    ['Benfica', 'Benfica', 'Lisboa', 'Portugal', '#C8102E', ['SL Benfica', 'Sport Lisboa e Benfica'], [1816]],
    ['FC Porto', 'Porto', 'Oporto', 'Portugal', '#00428C', ['Oporto'], [375]],
    ['Sporting de Lisboa', 'Sporting CP', 'Lisboa', 'Portugal', '#00703C', ['Sporting CP', 'Sporting Lisbon'], [1205]],
    ['Boca Juniors', 'Boca', 'Buenos Aires', 'Argentina', '#0F3B7A', ['CA Boca Juniors']],
    ['River Plate', 'River', 'Buenos Aires', 'Argentina', '#C8102E', ['CA River Plate']],
    ['Flamengo', 'Flamengo', 'Río de Janeiro', 'Brasil', '#B0120A', ['CR Flamengo']],
    // No «Club América»: sin «Club» quedaría «América», que también es un continente.
    ['América de México', 'América', 'Ciudad de México', 'México', '#0F3B7A', ['Club América', 'CF América']],
    ['Guadalajara', 'Chivas', 'Guadalajara', 'México', '#C8102E', ['Chivas', 'CD Guadalajara']],
    ['Inter Miami CF', 'Inter Miami', 'Miami', US, '#A8557A', ['Inter Miami']],
  ]),
  ...of('baloncesto', [
    ['Los Angeles Lakers', 'Lakers', 'Los Ángeles', US, '#552583', ['Lakers']],
    ['Golden State Warriors', 'Warriors', 'San Francisco', US, '#1D428A', ['Warriors']],
    ['Boston Celtics', 'Celtics', 'Boston', US, '#007A33', ['Celtics']],
    ['New York Knicks', 'Knicks', 'Nueva York', US, '#006BB6', ['Knicks']],
    ['Chicago Bulls', 'Bulls', 'Chicago', US, '#CE1141', ['Bulls']],
    ['Miami Heat', 'Heat', 'Miami', US, '#98002E'],
    ['Milwaukee Bucks', 'Bucks', 'Milwaukee', US, '#00471B', ['Bucks']],
    ['Denver Nuggets', 'Nuggets', 'Denver', US, '#0E2240', ['Nuggets']],
    ['Dallas Mavericks', 'Mavericks', 'Dallas', US, '#00538C', ['Mavericks', 'Mavs']],
    ['Philadelphia 76ers', '76ers', 'Filadelfia', US, '#006BB6', ['76ers', 'Sixers']],
    ['San Antonio Spurs', 'Spurs', 'San Antonio', US, '#3C3F41', ['Spurs']],
    ['Oklahoma City Thunder', 'Thunder', 'Oklahoma City', US, '#007AC1', ['Thunder']],
    ['Minnesota Timberwolves', 'Wolves', 'Mineápolis', US, '#0C2340', ['Timberwolves', 'Wolves']],
    ['Houston Rockets', 'Rockets', 'Houston', US, '#CE1141', ['Rockets']],
  ]),
  ...of('futbol-americano', [
    ['Kansas City Chiefs', 'Chiefs', 'Kansas City', US, '#C8102E', ['Chiefs']],
    ['Dallas Cowboys', 'Cowboys', 'Dallas', US, '#003594', ['Cowboys']],
    ['San Francisco 49ers', '49ers', 'San Francisco', US, '#AA0000', ['49ers', 'Niners']],
    ['Philadelphia Eagles', 'Eagles', 'Filadelfia', US, '#004C54', ['Eagles']],
    ['Green Bay Packers', 'Packers', 'Green Bay', US, '#203731', ['Packers']],
    ['New England Patriots', 'Patriots', 'Boston', US, '#002244', ['Patriots']],
    ['Pittsburgh Steelers', 'Steelers', 'Pittsburgh', US, '#2B2B2B', ['Steelers']],
    ['Buffalo Bills', 'Bills', 'Búfalo', US, '#00338D'],
    ['Baltimore Ravens', 'Ravens', 'Baltimore', US, '#241773', ['Ravens']],
    ['Chicago Bears', 'Bears', 'Chicago', US, '#0B162A', ['Bears']],
    ['Las Vegas Raiders', 'Raiders', 'Las Vegas', US, '#3C3F41', ['Raiders']],
    ['Miami Dolphins', 'Dolphins', 'Miami', US, '#00777D', ['Dolphins']],
  ]),
  ...of('beisbol', [
    ['New York Yankees', 'Yankees', 'Nueva York', US, '#0C2340', ['Yankees']],
    ['Los Angeles Dodgers', 'Dodgers', 'Los Ángeles', US, '#005A9C', ['Dodgers']],
    ['Boston Red Sox', 'Red Sox', 'Boston', US, '#BD3039', ['Red Sox']],
    ['Chicago Cubs', 'Cubs', 'Chicago', US, '#0E3386', ['Cubs']],
    ['New York Mets', 'Mets', 'Nueva York', US, '#002D72', ['Mets']],
    ['Houston Astros', 'Astros', 'Houston', US, '#002D62', ['Astros']],
    ['Atlanta Braves', 'Braves', 'Atlanta', US, '#CE1141', ['Braves']],
    ['Toronto Blue Jays', 'Blue Jays', 'Toronto', 'Canadá', '#134A8E', ['Blue Jays']],
  ]),
  ...of('hockey-hielo', [
    ['Toronto Maple Leafs', 'Maple Leafs', 'Toronto', 'Canadá', '#00205B', ['Maple Leafs']],
    ['Montreal Canadiens', 'Canadiens', 'Montreal', 'Canadá', '#AF1E2D', ['Canadiens']],
    ['New York Rangers', 'Rangers', 'Nueva York', US, '#0038A8', ['Rangers']],
    ['Boston Bruins', 'Bruins', 'Boston', US, '#7A5C00', ['Bruins']],
    ['Edmonton Oilers', 'Oilers', 'Edmonton', 'Canadá', '#041E42', ['Oilers']],
    ['Florida Panthers', 'Panthers', 'Sunrise', US, '#C8102E', ['Panthers']],
    ['Vegas Golden Knights', 'Golden Knights', 'Las Vegas', US, '#5C4A1E', ['Golden Knights']],
    ['Chicago Blackhawks', 'Blackhawks', 'Chicago', US, '#CF0A2C', ['Blackhawks']],
  ]),
];

/**
 * Cada competición, de un solo proveedor: si estuviera en los dos, sus partidos saldrían repetidos. Las de football-data.org
 * solo se encienden si hay FOOTBALL_DATA_TOKEN. En OpenLigaDB, `uel2026` lleva el año: habrá que cambiarlo en la próxima temporada.
 */
export const REAL_COMPETITIONS = [
  { provider: 'openligadb', code: 'pl', name: 'Premier League' },
  { provider: 'openligadb', code: 'ucl', name: 'Champions League' },
  { provider: 'openligadb', code: 'uel2026', name: 'Europa League' },
  { provider: 'openligadb', code: 'bl1', name: 'Bundesliga' },
  { provider: 'football-data', code: 'PD', name: 'LaLiga' },
  { provider: 'football-data', code: 'SA', name: 'Serie A' },
  { provider: 'football-data', code: 'FL1', name: 'Ligue 1' },
];

const ESPN_TERMS = 'https://www.espn.com/espn/news/story?page=rssinfo';
const espn = (slug: string, label: string, path: string, sport: string) => ({
  slug: `espn-${slug}`,
  name: `ESPN.com (${label})`,
  homepageUrl: `https://www.espn.com/${path}/`,
  kind: 'feed',
  endpointUrl: `https://www.espn.com/espn/rss/${path}/news`,
  adapterConfig: { verbatim: true, sport },
  language: 'en',
  contentPolicy: 'snippet',
  maxExcerptChars: 300,
  attributionTemplate: 'Fuente: {source} · {author}',
  minPollIntervalS: 1800,
  termsUrl: ESPN_TERMS,
  termsNotes:
    'ESPN permite mostrar sus feeds RSS en webs y apps si se dice que los proporciona ESPN, se enlaza con la dirección del feed, ' +
    'no se añade publicidad dentro y no se cambian titulares, resúmenes ni enlaces (tampoco traducir ni recortar).',
});

export const REAL_SOURCES = [
  espn('futbol', 'fútbol', 'soccer', 'futbol'),
  espn('nba', 'NBA', 'nba', 'baloncesto'),
  espn('nfl', 'NFL', 'nfl', 'futbol-americano'),
  espn('mlb', 'MLB', 'mlb', 'beisbol'),
  espn('nhl', 'NHL', 'nhl', 'hockey-hielo'),
];

/** En español, pero sin permiso confirmado: se crea siempre desactivada y sin términos, así que no se puede activar. */
export const PENDING_SOURCES = [
  {
    slug: 'espn-deportes',
    name: 'ESPN Deportes',
    homepageUrl: 'https://espndeportes.espn.com/',
    kind: 'feed',
    endpointUrl: 'https://espndeportes.espn.com/espn/rss/news',
    adapterConfig: {
      verbatim: true,
      sportByPath: { '/futbol/': 'futbol', '/basquetbol/': 'baloncesto', '/futbol-americano/': 'futbol-americano', '/beisbol/': 'beisbol' },
    },
    language: 'es',
    contentPolicy: 'snippet',
    maxExcerptChars: 300,
    attributionTemplate: 'Fuente: {source} · {author}',
    minPollIntervalS: 1800,
    termsUrl: null,
    termsNotes:
      `PENDIENTE. La página de permisos de ESPN (${ESPN_TERMS}) enumera los feeds de espn.com y no nombra este. ` +
      'Confirma con ESPN que también vale para ESPN Deportes antes de rellenar los términos y activarla.',
  },
];

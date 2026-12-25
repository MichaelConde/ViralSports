// «Ensayo» del recorrido 2: la editora del Atlético Ribera suma un gol por la API mientras la app
// está en la pantalla de partido. Corre en el ordenador (no en el teléfono): API_ORIGIN es
// http://localhost:3000 aunque la app use http://10.0.2.2:3000.
// JavaScript ES5 a propósito: funciona con cualquier motor de Maestro.
var api = API_ORIGIN + '/v1';

var login = http.post(api + '/auth/login', {
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: 'editora.ribera@viralsports.test', password: SEED_PASSWORD }),
});
if (!login.ok) throw new Error('No se pudo entrar como editora (' + login.status + '): ' + login.body);
var token = json(login.body).token;

var ficha = http.get(api + '/teams/atletico-ribera');
if (!ficha.ok) throw new Error('No se pudo leer la ficha del Atlético Ribera (' + ficha.status + ')');
var partido = json(ficha.body).liveMatches[0];
if (!partido) throw new Error('La semilla debe tener el partido en directo Atlético Ribera – Montaña CF');

var goles1 = (partido.score1 === null ? 0 : partido.score1) + 1;
var goles2 = partido.score2 === null ? 0 : partido.score2;

var cambio = http.request(api + '/matches/' + partido.id + '/score', {
  method: 'PUT',
  headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
  body: JSON.stringify({ status: 'live', score1: goles1, score2: goles2, minute: 75, period: null }),
});
if (!cambio.ok) throw new Error('El ensayo no pudo cambiar el marcador (' + cambio.status + '): ' + cambio.body);

// Frase que el lector de pantalla anuncia en el marcador de la app.
output.marcador = 'Atlético Ribera ' + goles1 + ', Montaña CF ' + goles2 + '\\. En directo.*';

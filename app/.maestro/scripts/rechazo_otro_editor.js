// Recorrido 5: el editor de los Halcones intenta, por la API, corregir el marcador y publicar una
// noticia del Atlético Ribera. El servidor debe rechazar ambas con 403 FORBIDDEN_TEAM.
// JavaScript ES5 a propósito: funciona con cualquier motor de Maestro.
var api = API_ORIGIN + '/v1';

var login = http.post(api + '/auth/login', {
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: 'editor.halcones@viralsports.test', password: SEED_PASSWORD }),
});
if (!login.ok) throw new Error('No se pudo entrar como editor de los Halcones (' + login.status + ')');
var headers = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + json(login.body).token };

var ficha = json(http.get(api + '/teams/atletico-ribera').body);
var partido = ficha.liveMatches[0];
if (!partido) throw new Error('La semilla debe tener el partido en directo Atlético Ribera – Montaña CF');

function esperaRechazo(nombre, respuesta) {
  var codigo = respuesta.status === 403 ? json(respuesta.body).error.code : null;
  if (codigo !== 'FORBIDDEN_TEAM') {
    throw new Error(nombre + ': se esperaba 403 FORBIDDEN_TEAM y llegó ' + respuesta.status + ' ' + respuesta.body);
  }
}

esperaRechazo(
  'Corregir marcador ajeno',
  http.request(api + '/matches/' + partido.id + '/score', {
    method: 'PUT',
    headers: headers,
    body: JSON.stringify({ status: 'live', score1: 0, score2: 9, minute: 80, period: null }),
  })
);

esperaRechazo(
  'Publicar noticia de otro equipo',
  http.post(api + '/news', {
    headers: headers,
    body: JSON.stringify({
      teamId: ficha.team.id,
      title: 'Esto no debería publicarse',
      summary: '',
      body: 'Intento de un editor de otro equipo.',
      relatedTeamIds: [],
      status: 'published',
    }),
  })
);

output.rechazos = 'ok';

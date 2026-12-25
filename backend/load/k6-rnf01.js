// RNF-01 · «La ficha de equipo y el listado responden en menos de 800 ms (p95) con 20 peticiones por
// segundo durante 10 minutos». Se acepta con una prueba de carga contra la API en un entorno de ensayo,
// con el proveedor sustituido por una respuesta fija para no gastar el cupo real (plan de pruebas, k6).
//
// Preparar el ensayo (ver README.md de la raíz):
//   PowerShell: $env:VIRALSPORTS_ENV_FILE = "./backend/ensayo.env"     # RATE_LIMIT_PER_MINUTE=3000
//   docker compose --profile ensayo up -d --build
//   docker compose --profile ensayo run --rm api node dist/scripts/seed.js
// Ejecutar (k6 instalado aparte; BASE_URL por defecto http://localhost:3000):
//   k6 run backend/load/k6-rnf01.js
//   k6 run -e BASE_URL=http://staging.ejemplo:3000 -e DURATION=1m backend/load/k6-rnf01.js   # pasada corta
//
// Solo lectura y sin sesión: es el tráfico de visitante, que es el que más pesa (RF-19). No escribe nada.
// El tope normal de la API es de 600 peticiones por minuto e IP; desde una sola máquina, 20 rps lo superan,
// por eso el ensayo sube RATE_LIMIT_PER_MINUTE. Un 429 cuenta como fallo y rompe el umbral de errores.

import http from 'k6/http';
import { check, fail } from 'k6';

const BASE_URL = (__ENV.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const API = `${BASE_URL}/v1`;
const RATE = Number(__ENV.RATE || 20);
const DURATION = __ENV.DURATION || '10m';

export const options = {
  scenarios: {
    rnf01: {
      // Llegadas a ritmo constante: 20 peticiones por segundo aunque la API se frene (no se autorregula).
      executor: 'constant-arrival-rate',
      rate: RATE,
      timeUnit: '1s',
      duration: DURATION,
      preAllocatedVUs: 20,
      maxVUs: 100,
    },
  },
  thresholds: {
    // El criterio de aceptación, por separado para cada pantalla.
    'http_req_duration{pantalla:ficha}': ['p(95)<800'],
    'http_req_duration{pantalla:listado}': ['p(95)<800'],
    // Sin errores apreciables (incluye 429 y 5xx) y sin peticiones perdidas por falta de VUs.
    http_req_failed: ['rate<0.01'],
    checks: ['rate>0.99'],
    dropped_iterations: ['count<10'],
  },
  summaryTrendStats: ['avg', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
};

/** Día UTC de hoy, como lo pide el tablero de resultados de la app (máximo 8 días). */
function todayRange() {
  const now = new Date();
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const to = new Date(from.getTime() + 24 * 60 * 60 * 1000);
  return { from: from.toISOString(), to: to.toISOString() };
}

export function setup() {
  const health = http.get(`${API}/health`);
  if (health.status !== 200) fail(`La API no responde en ${API}/health (estado ${health.status})`);

  const teams = http.get(`${API}/teams?limit=50`);
  if (teams.status !== 200) fail(`GET /v1/teams devolvió ${teams.status}`);
  const items = teams.json('items') || [];
  if (items.length === 0) fail('No hay equipos: aplica la semilla antes de la prueba.');

  const sports = (http.get(`${API}/sports`).json('items') || []).map((s) => s.id);
  return { slugs: items.map((t) => t.slug), sports, range: todayRange() };
}

function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

/** Los listados que abre la app: tablero del día, noticias recientes, equipos de un deporte y búsqueda. */
function listado(data) {
  const r = Math.random();
  if (r < 0.35) {
    const q = `from=${encodeURIComponent(data.range.from)}&to=${encodeURIComponent(data.range.to)}`;
    return { url: `${API}/matches?${q}`, name: 'GET /v1/matches?from&to' };
  }
  if (r < 0.7) return { url: `${API}/news?limit=20`, name: 'GET /v1/news' };
  if (r < 0.9 && data.sports.length > 0) {
    return { url: `${API}/teams?sport=${encodeURIComponent(pick(data.sports))}&limit=20`, name: 'GET /v1/teams?sport' };
  }
  return { url: `${API}/teams?q=${encodeURIComponent(pick(['rib', 'hal', 'osos', 'costa']))}`, name: 'GET /v1/teams?q' };
}

export default function (data) {
  // Mitad ficha de equipo (la pantalla más visitada, una sola petición) y mitad listados.
  const ficha = Math.random() < 0.5;
  const target = ficha
    ? { url: `${API}/teams/${encodeURIComponent(pick(data.slugs))}`, name: 'GET /v1/teams/:slug' }
    : listado(data);

  const res = http.get(target.url, {
    headers: { Accept: 'application/json' },
    tags: { pantalla: ficha ? 'ficha' : 'listado', name: target.name },
    timeout: '10s',
  });

  check(res, {
    'responde 200': (r) => r.status === 200,
    'trae JSON': (r) => (r.headers['Content-Type'] || '').includes('application/json'),
    'ficha completa': (r) => !ficha || (r.status === 200 && r.json('team.slug') !== undefined),
  });
}

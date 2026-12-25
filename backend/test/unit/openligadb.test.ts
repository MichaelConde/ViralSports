import { describe, expect, it } from 'vitest';
import { FakeClock } from '../../src/lib/clock.js';
import { sportOf } from '../../src/modules/external-news/ingest/ingest-service.js';
import { nameVariants, TeamMatcher } from '../../src/modules/external-news/domain/team-matcher.js';
import { OpenLigaClient } from '../../src/provider/openligadb/client.js';
import { mapOpenLigaMatches, seasonOf } from '../../src/provider/openligadb/mapper.js';
import type { DbQuota } from '../../src/provider/quota.js';
import { REAL_COMPETITIONS, REAL_TEAMS, REAL_SOURCES } from '../../scripts/real-catalog.js';
import { slugify } from '../../src/lib/text.js';
import { rawMatch } from '../openliga-fixture.js';

const START = '2026-12-20T14:30:00Z';
const at = (min: number) => new Date(Date.parse(START) + min * 60_000);
const one = (over: object, now: Date) => mapOpenLigaMatches([rawMatch({ matchDateTimeUTC: START, ...over })], 'pl', now).matches[0]!;

describe('OpenLigaDB → modelo canónico', () => {
  it('deduce el estado por la hora y no inventa el minuto', () => {
    expect(one({}, at(-10)).state).toEqual({ status: 'scheduled', score1: null, score2: null, detail: null });
    const live = one({ goals: [{ scoreTeam1: 0, scoreTeam2: 1, matchMinute: 12, goalGetterName: 'A. Delantera' }] }, at(30));
    expect(live.state).toMatchObject({ status: 'live', score1: 0, score2: 1, detail: { minute: null, goals: [{ side: 2, minute: 12 }] } });
  });

  it('un partido sin cerrar horas después no se da por jugado, en juego ni aplazado', () => {
    expect(one({}, at(600)).state).toMatchObject({ status: 'scheduled', score1: null });
  });

  it('marcador final con prórroga y penaltis, descanso aparte y bando del gol por el marcador', () => {
    const m = one(
      {
        matchIsFinished: true,
        matchResults: [
          { resultTypeKind: 'HalfTime', pointsTeam1: 1, pointsTeam2: 0 },
          { resultTypeKind: 'After90Minutes', pointsTeam1: 1, pointsTeam2: 1 },
          { resultTypeKind: 'AfterExtraTime', pointsTeam1: 2, pointsTeam2: 2 },
          { resultTypeKind: 'AfterPenalties', pointsTeam1: 6, pointsTeam2: 5 },
        ],
        goals: [
          { scoreTeam1: 1, scoreTeam2: 1, matchMinute: 80, goalGetterName: 'B', isOwnGoal: true },
          { scoreTeam1: 1, scoreTeam2: 0, matchMinute: 10, goalGetterName: 'A', isPenalty: true },
        ],
      },
      at(200),
    );
    expect(m.state).toMatchObject({ status: 'finished', score1: 2, score2: 2 });
    expect(m.state.detail).toMatchObject({
      halfTime: { score1: 1, score2: 0 },
      penalties: { score1: 6, score2: 5 },
      goals: [{ side: 1, kind: 'penalty' }, { side: 2, kind: 'own' }],
    });
  });

  it('descarta solo el partido que no cumple el contrato', () => {
    const r = mapOpenLigaMatches([{ roto: true }, rawMatch({ matchDateTimeUTC: START })], 'pl', at(0));
    expect([r.matches.length, r.discarded]).toEqual([1, 1]);
    expect(() => mapOpenLigaMatches({}, 'pl', at(0))).toThrow(/Contrato/);
  });

  it('la temporada empieza en julio', () => {
    expect([seasonOf(new Date('2026-12-25')), seasonOf(new Date('2027-03-01')), seasonOf(new Date('2027-07-02'))]).toEqual([2026, 2026, 2027]);
  });
});

describe('cliente de OpenLigaDB', () => {
  it('se identifica y, tras un 429, espera cada vez más sin volver a llamar', async () => {
    const clock = new FakeClock();
    clock.set('2026-12-25T12:00:00Z');
    const calls: string[] = [];
    const quota = { reserve: async () => 1, complete: async () => {} } as unknown as DbQuota;
    const client = new OpenLigaClient('https://ol.example', 'BotDePrueba/1', quota, clock, async (_url, init) => {
      calls.push((init.headers as Record<string, string>)['User-Agent']!);
      return new Response('', { status: 429 });
    });
    await expect(client.table('pl', 2026)).rejects.toThrow(/429/);
    await expect(client.table('pl', 2026)).rejects.toThrow(/429/);
    expect(calls).toEqual(['BotDePrueba/1']);
    clock.advance(61_000);
    await expect(client.table('pl', 2026)).rejects.toThrow();
    clock.advance(61_000);
    await expect(client.table('pl', 2026)).rejects.toThrow();
    expect(calls).toHaveLength(2); // la segunda espera ya es de 2 minutos
  });
});

describe('etiquetado con equipos reales', () => {
  const matcher = (sport: string) =>
    new TeamMatcher(REAL_TEAMS.filter((t) => t.sport === sport).map((t) => ({ teamId: t.name, terms: [...nameVariants(t.name), ...(t.alias ?? [])] })));

  it('distingue equipos que comparten nombre', () => {
    expect(matcher('futbol').match('Inter Milan beat Roma')).toEqual(expect.arrayContaining(['Inter de Milán', 'AS Roma']));
    expect(matcher('futbol').match('Inter Milan beat Roma')).not.toContain('AC Milan');
    expect(matcher('futbol').match('Milan and Inter Milan draw')).toEqual(expect.arrayContaining(['AC Milan', 'Inter de Milán']));
    expect(matcher('futbol').match("Brazil's clubs rule South America, reports The Athletic")).toEqual([]);
    expect(matcher('futbol').match('Spurs win')).toEqual(['Tottenham Hotspur']);
    expect(matcher('baloncesto').match('Spurs win')).toEqual(['San Antonio Spurs']);
  });

  it('el deporte sale de la fuente o de la dirección; lo de otros deportes no se etiqueta', () => {
    expect(sportOf({ sport: 'futbol' }, 'https://m.example/x')).toBe('futbol');
    expect(sportOf({}, 'https://m.example/x')).toBeNull();
    const cfg = { sportByPath: { '/futbol/': 'futbol', '/futbol-americano/': 'futbol-americano' } };
    expect(sportOf(cfg, 'https://m.example/futbol-americano/nfl/1')).toBe('futbol-americano');
    expect(sportOf(cfg, 'https://m.example/boxeo/1')).toBe('other');
  });

  it('el catálogo no repite equipos ni números de proveedor, y las fuentes no permiten retocar', () => {
    const slugs = REAL_TEAMS.map((t) => slugify(t.name));
    const refs = REAL_TEAMS.flatMap((t) => t.ol ?? []);
    expect(new Set(slugs).size).toBe(slugs.length);
    expect(new Set(refs).size).toBe(refs.length);
    const fd = REAL_TEAMS.flatMap((t) => t.fd ?? []);
    expect(new Set(fd).size).toBe(fd.length);
    expect(REAL_TEAMS.flatMap((t) => t.alias ?? []).every((a) => a.length >= 3 && a.length <= 60)).toBe(true);
    expect(REAL_SOURCES.every((s) => s.adapterConfig.verbatim)).toBe(true);
  });

  it('ninguna competición viene de los dos proveedores: sus partidos saldrían repetidos', () => {
    const names = REAL_COMPETITIONS.map((c) => c.name);
    expect(new Set(names).size).toBe(names.length);
    // En football-data.org, PL, CL, EL y BL1 son las que ya trae OpenLigaDB.
    expect(REAL_COMPETITIONS.filter((c) => c.provider === 'football-data').map((c) => c.code)).toEqual(['PD', 'SA', 'FL1']);
  });

  it('«Lens» y «Como» sueltos no etiquetan a sus clubes', () => {
    expect(matcher('futbol').match('Como siempre, a photo lens was used')).toEqual([]);
    expect(matcher('futbol').match('RC Lens beat Lille')).toEqual(expect.arrayContaining(['RC Lens', 'Lille OSC']));
  });
});

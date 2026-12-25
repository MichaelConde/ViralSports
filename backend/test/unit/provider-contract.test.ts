import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { mapMatch, mapStandings, mapStatus, ProviderContractError } from '../../src/provider/football-data/mapper.js';
import type { FdMatchesResponse, FdStandingsResponse } from '../../src/provider/football-data/types.js';

/**
 * Prueba de contrato: si football-data.org cambia un campo, falla aquí, no en el teléfono.
 * El JSON de ejemplo vive en el repositorio (test/fixtures).
 */
const fixture = (name: string) => JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8'));

describe('mapeo football-data.org → modelo canónico', () => {
  const res = fixture('football-data-matches.json') as FdMatchesResponse;

  it('partido en juego: marcador, minuto, descanso y goles con su lado', () => {
    const m = mapMatch(res.matches[0]!);
    expect(m.providerRef).toBe('900001');
    expect(m.competitionCode).toBe('PD');
    expect(m.kickoffAt.toISOString()).toBe('2026-12-17T17:30:00.000Z');
    expect(m.home).toEqual({ providerRef: '501', name: 'Club Atlético Ribera', shortName: 'At. Ribera' });
    expect(m.state.status).toBe('live');
    expect([m.state.score1, m.state.score2]).toEqual([2, 1]);
    expect(m.state.detail).toMatchObject({
      kind: 'football',
      minute: 67,
      halfTime: { score1: 1, score2: 1 },
      goals: [
        { minute: 12, side: 1, kind: 'regular', scorer: 'J. Pérez' },
        { minute: 40, side: 2, kind: 'penalty' },
        { minute: 61, side: 1, kind: 'own' },
      ],
    });
  });

  it('programado: sin marcador ni detalle', () => {
    const m = mapMatch(res.matches[1]!);
    expect(m.state).toEqual({ status: 'scheduled', score1: null, score2: null, detail: null });
  });

  it('PAUSED se lee como descanso de un partido en juego', () => {
    const m = mapMatch(res.matches[2]!);
    expect(m.state.status).toBe('live');
    expect(m.state.detail).toMatchObject({ period: 'half_time' });
  });

  it('un estado desconocido rompe el contrato de forma explícita', () => {
    expect(() => mapStatus('EXPLODED')).toThrow(ProviderContractError);
    expect(() => mapMatch({ ...res.matches[0]!, score: undefined } as never)).toThrow(ProviderContractError);
  });

  it('todos los estados documentados tienen traducción', () => {
    for (const s of ['SCHEDULED', 'TIMED', 'IN_PLAY', 'PAUSED', 'FINISHED', 'SUSPENDED', 'POSTPONED', 'CANCELLED', 'AWARDED']) {
      expect(() => mapStatus(s)).not.toThrow();
    }
  });

  it('clasificación: usa la tabla TOTAL y etiqueta la temporada', () => {
    const { season, rows } = mapStandings(fixture('football-data-standings.json') as FdStandingsResponse);
    expect(season).toBe('2026-2027');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ position: 1, played: 16, won: 11, drawn: 3, lost: 2, pointsFor: 30, points: 36 });
  });
});

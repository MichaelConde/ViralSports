import { describe, expect, it } from 'vitest';
import { assertCanPost, isWithinEditWindow } from '../../src/domain/forum-rules.js';
import { isStale, needsLivePolling, sameScoreState } from '../../src/domain/match.js';
import { policy, type Actor } from '../../src/domain/permissions.js';
import { AppError } from '../../src/lib/errors.js';

const now = new Date('2026-12-17T18:00:00Z');
const minutes = (n: number) => new Date(now.getTime() + n * 60_000);

describe('regla de los 15 minutos (RF-14)', () => {
  it('permite editar hasta el minuto 14:59 y no en el 15', () => {
    expect(isWithinEditWindow(minutes(-14.98), now)).toBe(true);
    expect(isWithinEditWindow(minutes(-15), now)).toBe(false);
  });
});

describe('cupo del foro (RNF-10)', () => {
  const tryPost = (last: Date | null, n: number) => {
    try {
      assertCanPost({ lastPostAt: last, postsLastHour: n }, now);
      return 'ok';
    } catch (e) {
      return (e as AppError).code;
    }
  };
  it('exige 10 s entre mensajes', () => {
    expect(tryPost(new Date(now.getTime() - 9_000), 1)).toBe('POST_TOO_SOON');
    expect(tryPost(new Date(now.getTime() - 10_000), 1)).toBe('ok');
  });
  it('máximo 30 por hora', () => {
    expect(tryPost(minutes(-5), 29)).toBe('ok');
    expect(tryPost(minutes(-5), 30)).toBe('POST_HOURLY_LIMIT');
  });
  it('indica cuántos segundos esperar', () => {
    try {
      assertCanPost({ lastPostAt: new Date(now.getTime() - 4_000), postsLastHour: 1 }, now);
    } catch (e) {
      expect((e as AppError).retryAfterSeconds).toBe(6);
    }
  });
});

describe('antigüedad del dato (RF-10)', () => {
  const base = { status: 'live' as const, source: 'provider' as const, stale: false };
  it('un partido en juego sin confirmar en 3 min es viejo', () => {
    expect(isStale({ ...base, updatedAt: minutes(-2) }, now, 180_000)).toBe(false);
    expect(isStale({ ...base, updatedAt: minutes(-4) }, now, 180_000)).toBe(true);
  });
  it('el marcado explícito del worker manda', () => {
    expect(isStale({ ...base, stale: true, updatedAt: now }, now, 180_000)).toBe(true);
  });
  it('un marcador manual o finalizado no caduca', () => {
    expect(isStale({ ...base, source: 'editor', updatedAt: minutes(-60) }, now, 180_000)).toBe(false);
    expect(isStale({ ...base, status: 'finished', updatedAt: minutes(-60) }, now, 180_000)).toBe(false);
  });
});

describe('detección de cambios de marcador', () => {
  it('no ve cambio cuando solo cambia el orden de las claves (jsonb las reordena)', () => {
    const a = { status: 'live' as const, score1: 1, score2: 0, detail: { kind: 'manual' as const, minute: 10, period: null } };
    const b = { ...a, detail: JSON.parse('{"period":null,"minute":10,"kind":"manual"}') };
    expect(sameScoreState(a, b)).toBe(true);
    expect(sameScoreState(a, { ...a, score2: 1 })).toBe(false);
    expect(sameScoreState(a, { ...a, detail: { ...a.detail, minute: 11 } })).toBe(false);
  });
});

describe('cuándo consultar al proveedor', () => {
  it('en juego siempre; programado solo cerca del inicio', () => {
    expect(needsLivePolling('live', minutes(-200), now)).toBe(true);
    expect(needsLivePolling('scheduled', minutes(4), now)).toBe(true);
    expect(needsLivePolling('scheduled', minutes(30), now)).toBe(false);
    expect(needsLivePolling('scheduled', minutes(-181), now)).toBe(false);
    expect(needsLivePolling('finished', now, now)).toBe(false);
  });
});

describe('permisos por rol', () => {
  const editorA: Actor = { id: 'e1', role: 'user', editorTeamIds: new Set(['A']) };
  const user: Actor = { id: 'u1', role: 'user', editorTeamIds: new Set() };
  const admin: Actor = { id: 'a1', role: 'admin', editorTeamIds: new Set() };

  it('visitante no publica; usuario sí', () => {
    expect(policy.postInForum(null)).toBe(false);
    expect(policy.postInForum(user)).toBe(true);
  });
  it('el editor solo actúa en sus equipos', () => {
    expect(policy.writeNews(editorA, 'A')).toBe(true);
    expect(policy.writeNews(editorA, 'B')).toBe(false);
    expect(policy.moderateForum(editorA, 'B')).toBe(false);
    expect(policy.editScore(editorA, { team1Id: 'B', team2Id: 'A' })).toBe(true);
    expect(policy.editScore(editorA, { team1Id: 'B', team2Id: 'C' })).toBe(false);
  });
  it('el administrador resuelve reportes pero no escribe noticias ni corrige marcadores', () => {
    expect(policy.resolveReport(admin, 'A')).toBe(true);
    expect(policy.writeNews(admin, 'A')).toBe(false);
    expect(policy.editScore(admin, { team1Id: 'A', team2Id: 'B' })).toBe(false);
    expect(policy.administer(editorA)).toBe(false);
  });
});

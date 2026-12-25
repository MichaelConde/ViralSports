import { describe, expect, it } from 'vitest';
import { activationProblems, applyPolicy, fieldsToPurge, gateForDisplay, renderAttribution, termsReviewDue } from '../../src/modules/external-news/domain/policy.js';
import type { SourcePolicy } from '../../src/modules/external-news/domain/types.js';
import { NOW } from '../external-news-helpers.js';

const policy = (o: Partial<SourcePolicy> = {}): SourcePolicy => ({
  content: 'snippet',
  maxExcerptChars: 50,
  image: 'none',
  modificationsAllowed: false,
  commercialUseAllowed: false,
  licenseName: null,
  licenseUrl: null,
  termsUrl: 'https://medio.test/terminos',
  termsReviewedAt: new Date('2026-12-01'),
  attributionTemplate: 'Fuente: {source}',
  retentionDays: 30,
  ...o,
});
const source = (p: SourcePolicy) => ({ homepageUrl: 'https://medio.test', endpointUrl: 'https://medio.test/rss', kind: 'feed' as const, apiKeyEnv: null, policy: p, language: 'es' });
const ctx = { blockedHosts: ['viralsportsnews.net'], commercialMode: false, now: NOW };
const draft = {
  externalId: 'x1',
  url: 'https://medio.test/nota?utm_source=rss',
  title: '<b>Titular</b>',
  excerptHtml: '<p>Un extracto bastante largo que el medio publica en su feed para describir la nota.</p>',
  bodyHtml: '<p>Cuerpo completo de la nota.</p>',
  author: 'Ana',
  publishedAt: new Date('2026-12-17T10:00:00Z'),
  imageUrl: 'https://img.medio.test/foto.jpg',
};

describe('activationProblems', () => {
  it('sin términos revisados no se puede activar', () => {
    const problems = activationProblems(source(policy({ termsReviewedAt: null, termsUrl: null })), ctx);
    expect(problems.join(' ')).toMatch(/términos/);
    expect(problems).toHaveLength(2);
  });

  it('texto completo exige licencia explícita: citar la fuente no basta', () => {
    const problems = activationProblems(source(policy({ content: 'full_text' })), ctx);
    expect(problems.join(' ')).toMatch(/licencia explícita/);
  });

  it('en modo comercial se rechazan fuentes que no lo permiten', () => {
    expect(activationProblems(source(policy()), { ...ctx, commercialMode: true })).toHaveLength(1);
    expect(activationProblems(source(policy({ commercialUseAllowed: true })), { ...ctx, commercialMode: true })).toHaveLength(0);
  });

  it('un dominio bloqueado no se puede activar', () => {
    const s = { ...source(policy()), endpointUrl: 'https://feeds.viralsportsnews.net/rss' };
    expect(activationProblems(s, ctx).join(' ')).toMatch(/bloqueado/);
  });

  it('una fuente revisada y en modo extracto se puede activar', () => {
    expect(activationProblems(source(policy()), ctx)).toEqual([]);
  });
});

describe('applyPolicy', () => {
  it('si el medio no deja modificar su feed, el extracto entra entero o no entra: nunca recortado', () => {
    const verbatim = (max: number) => ({ ...source(policy({ maxExcerptChars: max })), adapterConfig: { verbatim: true } });
    expect(applyPolicy(draft, verbatim(50), ctx)).toMatchObject({ ok: true, fields: { excerpt: null } });
    expect(applyPolicy(draft, verbatim(300), ctx)).toMatchObject({
      ok: true,
      fields: { excerpt: 'Un extracto bastante largo que el medio publica en su feed para describir la nota.' },
    });
  });

  it('link_only: solo titular, enlace y autor', () => {
    const r = applyPolicy(draft, source(policy({ content: 'link_only' })), ctx);
    expect(r.ok && r.fields).toMatchObject({ title: 'Titular', excerpt: null, body: null, imageUrl: null, originalUrl: 'https://medio.test/nota' });
  });

  it('snippet: extracto recortado, sin cuerpo y sin imagen', () => {
    const r = applyPolicy(draft, source(policy()), ctx);
    if (!r.ok) throw new Error(r.reason);
    expect([...r.fields.excerpt!].length).toBeLessThanOrEqual(50);
    expect(r.fields.excerpt!.endsWith('…')).toBe(true);
    expect(r.fields.body).toBeNull();
    expect(r.fields.imageUrl).toBeNull();
  });

  it('full_text con licencia e imágenes licenciadas: guarda cuerpo e imagen', () => {
    const p = policy({ content: 'full_text', image: 'licensed', licenseName: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/' });
    const r = applyPolicy(draft, source(p), ctx);
    if (!r.ok) throw new Error(r.reason);
    expect(r.fields.body).toBe('Cuerpo completo de la nota.');
    expect(r.fields.imageUrl).toBe('https://img.medio.test/foto.jpg');
  });

  it('descarta piezas que enlazan a un dominio bloqueado o fuera de la retención', () => {
    expect(applyPolicy({ ...draft, url: 'https://viralsportsnews.net/a' }, source(policy()), ctx)).toEqual({ ok: false, reason: 'dominio_bloqueado' });
    expect(applyPolicy({ ...draft, publishedAt: new Date('2026-10-01') }, source(policy()), ctx)).toEqual({ ok: false, reason: 'fuera_de_retencion' });
  });

  it('una imagen sin https no se guarda aunque haya licencia', () => {
    const p = policy({ image: 'licensed', licenseUrl: 'https://lic.test' });
    const r = applyPolicy({ ...draft, imageUrl: 'http://img.medio.test/a.jpg' }, source(p), ctx);
    expect(r.ok && r.fields.imageUrl).toBeNull();
  });
});

describe('gateForDisplay', () => {
  it('si la política se endurece, lo guardado ya no se sirve', () => {
    const row = { excerpt: 'texto', body: 'cuerpo', imageUrl: 'https://i.test/a.jpg' };
    expect(gateForDisplay(row, policy({ content: 'link_only' }))).toEqual({ excerpt: null, body: null, imageUrl: null });
    expect(gateForDisplay(row, policy())).toEqual({ excerpt: 'texto', body: null, imageUrl: null });
  });
});

describe('renderAttribution', () => {
  it('rellena fuente y autor, y limpia el separador si no hay autor', () => {
    expect(renderAttribution('Fuente: {source} · {author}', 'Diario', 'Ana')).toBe('Fuente: Diario · Ana');
    expect(renderAttribution('Fuente: {source} · {author}', 'Diario', null)).toBe('Fuente: Diario');
  });
});

describe('fieldsToPurge y revisión de términos', () => {
  it('bajar de texto completo a extracto borra cuerpos', () => {
    const before = policy({ content: 'full_text', licenseName: 'x', licenseUrl: 'https://l.test' });
    expect(fieldsToPurge(before, policy())).toMatchObject({ body: true, excerpt: false });
  });
  it('los términos se vuelven a revisar al cumplir un año', () => {
    expect(termsReviewDue(policy({ termsReviewedAt: new Date('2025-11-01') }), NOW)).toBe(true);
    expect(termsReviewDue(policy(), NOW)).toBe(false);
  });
});

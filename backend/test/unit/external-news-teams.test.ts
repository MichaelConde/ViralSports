import { describe, expect, it } from 'vitest';
import { htmlToText, normalizeSearch, truncateAtWord } from '../../src/lib/text.js';
import { nameVariants, TeamMatcher } from '../../src/modules/external-news/domain/team-matcher.js';

describe('etiquetado de equipos en piezas externas', () => {
  it('variantes de nombre sin siglas societarias, conservando «Real»', () => {
    expect(nameVariants('Club Atlético Ribera')).toEqual(['Club Atlético Ribera', 'Atlético Ribera']);
    expect(nameVariants('Montaña C.F.')).toEqual(['Montaña C.F.', 'Montaña']);
    expect(nameVariants('Real Sociedad Montaña')).toEqual(['Real Sociedad Montaña']);
    expect(nameVariants('FC Puerto Sur')).toEqual(['FC Puerto Sur', 'Puerto Sur']);
  });

  it('coincide con palabras completas, sin tildes ni mayúsculas', () => {
    const matcher = new TeamMatcher([
      { teamId: 'rib', terms: nameVariants('Club Atlético Ribera') },
      { teamId: 'mon', terms: ['Montaña'] },
      { teamId: 'int', terms: ['Inter'] },
    ]);
    expect(matcher.match('El ATLETICO RIBERA gana')).toEqual(['rib']);
    expect(matcher.match('Montañas de datos')).toEqual([]);
    expect(matcher.match('Un partido internacional')).toEqual([]);
    expect(matcher.match('Derbi', 'Ribera y Montaña empatan', null)).toEqual(['mon']);
  });
});

describe('utilidades de texto del núcleo', () => {
  it('normaliza tildes para buscar', () => {
    expect(normalizeSearch('  Atlético   RIBERA ')).toBe('atletico ribera');
  });
  it('convierte HTML en texto y decodifica entidades', () => {
    expect(htmlToText('<p>Hola&nbsp;<b>mundo</b> &#8217;x&#x2019;</p><style>p{}</style>')).toBe('Hola mundo ’x’');
  });
  it('recorta en palabra', () => {
    expect(truncateAtWord('uno dos tres cuatro cinco', 14)).toBe('uno dos tres…');
  });
});

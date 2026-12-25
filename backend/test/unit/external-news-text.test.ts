import { describe, expect, it } from 'vitest';
import { canonicalUrl, hostIsBlocked, htmlToText, redactSecretsInText, redactUrl, truncateAtWord } from '../../src/modules/external-news/domain/text.js';

describe('htmlToText', () => {
  it('quita etiquetas, scripts y decodifica entidades: el resultado es texto plano (RNF-11)', () => {
    const out = htmlToText('<p>Hola <b>mundo</b></p><script>alert(1)</script><p>A &amp; B&nbsp;C</p>');
    expect(out).toBe('Hola mundo\nA & B C');
    expect(out).not.toContain('<');
  });

  it('una etiqueta escapada queda como texto literal, nunca como HTML ejecutable', () => {
    expect(htmlToText('&lt;script&gt;x&lt;/script&gt;')).toBe('<script>x</script>');
  });
});

describe('truncateAtWord', () => {
  it('corta en palabra y añade elipsis', () => {
    expect(truncateAtWord('uno dos tres cuatro cinco', 14)).toBe('uno dos tres…');
  });
  it('no toca textos cortos', () => {
    expect(truncateAtWord('corto', 10)).toBe('corto');
  });
  it('respeta caracteres fuera del plano básico', () => {
    expect([...truncateAtWord('⚽⚽⚽⚽⚽⚽', 4)].length).toBeLessThanOrEqual(4);
  });
});

describe('canonicalUrl', () => {
  it('quita parámetros de seguimiento y fragmento', () => {
    expect(canonicalUrl('https://a.test/n?utm_source=x&id=1&fbclid=z#c')).toBe('https://a.test/n?id=1');
  });
  it('rechaza esquemas peligrosos y credenciales en la URL', () => {
    expect(canonicalUrl('javascript:alert(1)')).toBeNull();
    expect(canonicalUrl('https://user:pass@a.test/')).toBeNull();
  });
});

describe('hostIsBlocked', () => {
  it('bloquea el dominio y sus subdominios, no los parecidos', () => {
    expect(hostIsBlocked('https://www.viralsportsnews.net/x', ['viralsportsnews.net'])).toBe(true);
    expect(hostIsBlocked('https://viralsportsnews.net/x', ['viralsportsnews.net'])).toBe(true);
    expect(hostIsBlocked('https://notviralsportsnews.net/x', ['viralsportsnews.net'])).toBe(false);
  });
});

describe('redacción de secretos (RNF-08)', () => {
  it('oculta claves en URLs', () => {
    const out = redactUrl('https://api.test/search?q=x&api-key=SECRETO123');
    expect(out).not.toContain('SECRETO123');
    expect(out).toContain('api-key=REDACTED');
  });
  it('oculta claves en mensajes de error', () => {
    expect(redactSecretsInText('falló https://x.test/?api-key=SECRETO&q=1')).not.toContain('SECRETO');
  });
});

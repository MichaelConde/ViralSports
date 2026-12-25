import { describe, expect, it } from 'vitest';
import { FeedFormatError, parseFeed } from '../../src/modules/external-news/adapters/feed-adapter.js';
import { GuardianAdapter, parseGuardianSearch } from '../../src/modules/external-news/adapters/guardian-adapter.js';
import { PoliteFetcher } from '../../src/modules/external-news/fetch/polite-fetcher.js';
import type { NewsSource } from '../../src/modules/external-news/domain/types.js';
import { fakeFetch, fixture } from '../external-news-helpers.js';

describe('contrato RSS 2.0', () => {
  const items = parseFeed(fixture('rss-sintetico.xml'));

  it('lee las piezas con enlace y descarta las que no lo tienen', () => {
    expect(items.map((i) => i.externalId)).toEqual(['de-0001', 'https://diario-ejemplo.test/deportes/montana-portero', 'de-0003', 'de-0004']);
  });

  it('mapea autor, fecha, imagen y cuerpo sindicado', () => {
    const [first, second] = items;
    expect(first).toMatchObject({ author: 'Ana Ruiz', imageUrl: 'https://img.diario-ejemplo.test/ribera.jpg' });
    expect(first!.publishedAt?.toISOString()).toBe('2026-12-17T09:30:00.000Z');
    expect(first!.bodyHtml).toContain('CUERPO COMPLETO');
    expect(second).toMatchObject({ author: 'Luis Pérez', imageUrl: 'https://img.diario-ejemplo.test/portero.jpg' });
  });

  it('nunca guarda el correo del campo <author>', () => {
    expect(items.some((i) => i.author?.includes('@'))).toBe(false);
  });
});

it('un resumen que dice literalmente «null» cuenta como vacío', () => {
  const xml = '<rss version="2.0"><channel><item><title>T</title><link>https://m.example/1</link><description><![CDATA[null]]></description></item></channel></rss>';
  expect(parseFeed(xml)[0]!.excerptHtml).toBeNull();
});

describe('contrato Atom 1.0', () => {
  const items = parseFeed(fixture('atom-sintetico.xml'));

  it('usa el enlace alternate, el idioma del feed y la imagen enclosure', () => {
    expect(items[0]).toMatchObject({
      externalId: 'tag:revista-ejemplo.test,2026:empate',
      url: 'https://revista-ejemplo.test/n/empate#comentarios',
      title: 'Montaña &amp; Ribera empatan',
      author: 'Marta Gil',
      language: 'es',
      imageUrl: 'https://revista-ejemplo.test/i/empate.png',
    });
    expect(items[1]!.publishedAt).toBeNull();
  });
});

describe('feeds rotos', () => {
  it('un formato desconocido falla en local, no en el teléfono', () => {
    expect(() => parseFeed('<html><body>no es un feed</body></html>')).toThrow(FeedFormatError);
  });
});

describe('contrato API con clave (Guardian)', () => {
  it('mapea el JSON de ejemplo al borrador interno', () => {
    const items = parseGuardianSearch(fixture('guardian-search-sintetico.json'));
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ externalId: 'sport/2026/dec/17/ejemplo-uno', author: 'Jane Example', language: 'en' });
  });

  it('un error de la API se convierte en excepción legible', () => {
    expect(() => parseGuardianSearch('{"response":{"status":"error","message":"Invalid authentication credentials"}}')).toThrow(/Invalid authentication/);
  });

  const source = (content: 'snippet' | 'full_text'): NewsSource =>
    ({
      id: '00000000-0000-0000-0000-000000000001',
      kind: 'guardian',
      endpointUrl: null,
      adapterConfig: { section: 'sport' },
      apiKeyEnv: 'GUARDIAN_API_KEY',
      policy: { content, image: 'none' },
    }) as unknown as NewsSource;

  it('sin licencia de texto completo ni siquiera pide el cuerpo', () => {
    const url = new GuardianAdapter().buildUrl(source('snippet'), 'K');
    expect(new URL(url).searchParams.get('show-fields')).toBe('trailText,byline');
    expect(new GuardianAdapter().buildUrl(source('full_text'), 'K')).toContain('bodyText');
  });

  it('sin clave en el entorno falla con un mensaje que no expone nada', async () => {
    const { fn } = fakeFetch({});
    const http = new PoliteFetcher({ userAgent: 'test-agent/1.0', blockedHosts: [], fetchFn: fn });
    await expect(new GuardianAdapter().fetchLatest(source('snippet'), { http, secret: () => undefined })).rejects.toThrow(/GUARDIAN_API_KEY/);
  });
});

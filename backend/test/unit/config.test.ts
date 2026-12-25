import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config.js';

/** Lee un archivo .env del backend como lo hace `node --env-file` (CLAVE=valor, sin comentarios). */
function parseEnvFile(name: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of readFileSync(fileURLToPath(new URL(`../../${name}`, import.meta.url)), 'utf8').split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m) out[m[1]!] = m[2]!;
  }
  return out;
}

describe('loadConfig', () => {
  it('el .env.example tal cual arranca en desarrollo (claves vacías = sin definir)', () => {
    const config = loadConfig(parseEnvFile('.env.example'));
    expect(config.NODE_ENV).toBe('development');
    expect(config.FOOTBALL_DATA_TOKEN).toBeUndefined();
    expect(config.DATABASE_URL).toBe('pglite://./.data/dev');
  });

  it('backend/ensayo.env (perfil «ensayo» de docker compose) es válido y apunta al proveedor simulado', () => {
    const config = loadConfig({
      ...parseEnvFile('ensayo.env'),
      DATABASE_URL: 'postgres://viralsports:x@db:5432/viralsports',
    });
    expect(config.FOOTBALL_DATA_BASE_URL).toBe('http://mock-provider:4010/v4');
    expect(config.FOOTBALL_DATA_TOKEN).toBeDefined();
    expect(config.NODE_ENV).toBe('development');
  });

  it('una variable vacía usa el valor por defecto', () => {
    const config = loadConfig({ FOOTBALL_DATA_TOKEN: '', NEWS_BLOCKED_HOSTS: '  ', PORT: '' });
    expect(config.FOOTBALL_DATA_TOKEN).toBeUndefined();
    expect(config.NEWS_BLOCKED_HOSTS).toEqual(['viralsportsnews.net']);
    expect(config.PORT).toBe(3000);
    expect(config.RATE_LIMIT_PER_MINUTE).toBe(600);
  });

  it('una clave presente pero demasiado corta sigue siendo un error (sin mostrar su valor)', () => {
    expect(() => loadConfig({ FOOTBALL_DATA_TOKEN: 'corta' })).toThrow(/FOOTBALL_DATA_TOKEN/);
    try {
      loadConfig({ FOOTBALL_DATA_TOKEN: 'corta' });
    } catch (e) {
      expect(String(e)).not.toContain('corta');
    }
  });

  it('producción exige Postgres, SMTP y un User-Agent real para el lector de feeds', () => {
    expect(() => loadConfig({ NODE_ENV: 'production' })).toThrow(/DATABASE_URL[\s\S]*SMTP_URL[\s\S]*NEWS_USER_AGENT/);
  });
});

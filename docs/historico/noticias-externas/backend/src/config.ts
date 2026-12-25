import { z } from 'zod';

const schema = z.object({
  DATABASE_URL: z.string().min(1).default('pglite://./.data/dev'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET debe tener al menos 32 caracteres'),
  NEWS_USER_AGENT: z.string().min(10).default('ViralSportsBot/0.1 (+https://example.invalid/bot)'),
  NEWS_BLOCKED_HOSTS: z.string().default('viralsportsnews.net'),
  APP_COMMERCIAL_MODE: z.enum(['true', 'false']).default('false'),
});

export interface AppConfig {
  databaseUrl: string;
  port: number;
  jwtSecret: string;
  userAgent: string;
  blockedHosts: string[];
  commercialMode: boolean;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Configuración no válida: ${details}`);
  }
  const c = parsed.data;
  return {
    databaseUrl: c.DATABASE_URL,
    port: c.PORT,
    jwtSecret: c.JWT_SECRET,
    userAgent: c.NEWS_USER_AGENT,
    blockedHosts: c.NEWS_BLOCKED_HOSTS.split(',').map((h) => h.trim().toLowerCase()).filter(Boolean),
    commercialMode: c.APP_COMMERCIAL_MODE === 'true',
  };
}

/** Los secretos de proveedores se leen solo aquí, en el servidor, por nombre de variable. */
export function readSecret(envName: string): string | undefined {
  if (!/^[A-Z][A-Z0-9_]{2,60}$/.test(envName)) return undefined;
  const value = process.env[envName];
  return value && value.trim() ? value.trim() : undefined;
}

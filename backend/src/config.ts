import { z } from 'zod';

const bool = z
  .enum(['true', 'false', '1', '0'])
  .transform((v) => v === 'true' || v === '1');

const ConfigSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    HOST: z.string().default('0.0.0.0'),
    PORT: z.coerce.number().int().min(0).max(65535).default(3000),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
    TRUST_PROXY: bool.default(false),
    DATABASE_URL: z.string().min(1).default('pglite://./.data/dev'),
    UPLOAD_DIR: z.string().default('./uploads'),

    // Proveedor de marcadores. La clave vive SOLO aquí (RNF-08). Sin clave, el worker no consulta.
    FOOTBALL_DATA_TOKEN: z.string().min(10).optional(),
    FOOTBALL_DATA_BASE_URL: z.url().default('https://api.football-data.org/v4'),
    // Marcadores abiertos (ODbL), sin clave. Solo consulta las competiciones de OpenLigaDB dadas de alta y activas.
    OPENLIGADB_ENABLED: bool.default(true),
    OPENLIGADB_BASE_URL: z.url().default('https://api.openligadb.de'),
    PROVIDER_MAX_PER_MINUTE: z.coerce.number().int().min(1).max(10).default(10),
    WORKER_TICK_SECONDS: z.coerce.number().int().min(5).default(60),
    WORKER_IN_PROCESS: bool.default(false),
    LIVE_STALE_AFTER_SECONDS: z.coerce.number().int().min(60).default(180),

    // Medios externos (ADR-002). Identificación honesta del lector: pon una URL que explique el bot.
    NEWS_USER_AGENT: z.string().min(10).default('ViralSportsBot/0.1 (+https://example.invalid/bot)'),
    // Hosts de los que nunca se ingiere nada, separados por coma.
    NEWS_BLOCKED_HOSTS: z
      .string()
      .default('viralsportsnews.net')
      .transform((s) => s.split(',').map((h) => h.trim().toLowerCase()).filter(Boolean)),
    // true si la app tiene ingresos: dejan de servirse las fuentes que no permiten uso comercial.
    APP_COMMERCIAL_MODE: bool.default(false),
    NEWS_SOURCES_PER_TICK: z.coerce.number().int().min(0).max(20).default(3),

    // Cuentas
    SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(60),
    PASSWORD_SCRYPT_N: z.coerce.number().int().min(1024).default(32768),
    MAIL_TRANSPORT: z.enum(['console', 'smtp']).default('console'),
    SMTP_URL: z.string().optional(),
    MAIL_FROM: z.string().default('ViralSports <no-reply@viralsports.local>'),
    APP_RESET_URL: z.string().default('viralsports://restablecer'),

    // Tope global de peticiones por IP y minuto. Solo se sube en ensayo para la prueba de carga
    // (backend/load/k6-rnf01.js manda 20 rps desde una sola IP).
    RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(10).default(600),
  })
  .superRefine((cfg, ctx) => {
    if (cfg.NODE_ENV === 'production') {
      if (cfg.DATABASE_URL.startsWith('pglite://')) {
        ctx.addIssue({ code: 'custom', path: ['DATABASE_URL'], message: 'En producción se usa Postgres, no PGlite.' });
      }
      if (cfg.MAIL_TRANSPORT !== 'smtp' || !cfg.SMTP_URL) {
        ctx.addIssue({ code: 'custom', path: ['SMTP_URL'], message: 'En producción el correo debe salir por SMTP.' });
      }
      if (cfg.NEWS_USER_AGENT.includes('example.invalid')) {
        ctx.addIssue({ code: 'custom', path: ['NEWS_USER_AGENT'], message: 'Pon una URL real que explique el bot y cómo contactar.' });
      }
      if (cfg.WORKER_TICK_SECONDS < 60) {
        ctx.addIssue({ code: 'custom', path: ['WORKER_TICK_SECONDS'], message: 'Mínimo 60 s en producción.' });
      }
    }
  });

export type Config = z.infer<typeof ConfigSchema>;

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  // `CLAVE=` vacía (como en .env.example o en docker compose) cuenta como no definida: se usa el
  // valor por defecto y las claves opcionales quedan sin poner en vez de fallar por longitud.
  const defined = Object.fromEntries(Object.entries(env).filter(([, v]) => v !== undefined && v.trim() !== ''));
  const parsed = ConfigSchema.safeParse(defined);
  if (!parsed.success) {
    // Nunca se imprime el valor recibido: solo la ruta y el motivo.
    const problems = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n  ');
    throw new Error(`Configuración no válida:\n  ${problems}`);
  }
  return parsed.data;
}

export function testConfig(overrides: Partial<Config> = {}): Config {
  return {
    ...ConfigSchema.parse({ NODE_ENV: 'test', LOG_LEVEL: 'silent', DATABASE_URL: 'pglite://memory' }),
    PASSWORD_SCRYPT_N: 1024,
    ...overrides,
  };
}

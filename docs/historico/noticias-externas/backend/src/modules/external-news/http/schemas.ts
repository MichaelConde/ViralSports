import { z } from 'zod';

const httpUrl = z
  .string()
  .trim()
  .max(2000)
  .refine((v) => {
    try {
      const u = new URL(v);
      return u.protocol === 'https:' || u.protocol === 'http:';
    } catch {
      return false;
    }
  }, 'Debe ser una URL http(s) válida');

const nullableDate = z.union([z.null(), z.coerce.date()]).refine(
  (d) => d === null || d.getTime() <= Date.now() + 86_400_000,
  'La fecha de revisión no puede estar en el futuro',
);

export const sourceCreateSchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]{2,60}$/, 'Usa minúsculas, números y guiones (2 a 60)'),
  name: z.string().trim().min(2).max(120),
  homepageUrl: httpUrl,
  kind: z.enum(['feed', 'guardian']),
  endpointUrl: httpUrl.nullable().default(null),
  adapterConfig: z.record(z.string(), z.unknown()).default({}),
  apiKeyEnv: z
    .string()
    .regex(/^[A-Z][A-Z0-9_]{2,60}$/, 'Nombre de variable de entorno en MAYÚSCULAS, no la clave')
    .nullable()
    .default(null),
  language: z.string().regex(/^[a-z]{2}$/).default('es'),
  contentPolicy: z.enum(['link_only', 'snippet', 'full_text']).default('link_only'),
  maxExcerptChars: z.number().int().min(0).max(300).default(200),
  imagePolicy: z.enum(['none', 'licensed']).default('none'),
  modificationsAllowed: z.boolean().default(false),
  commercialUseAllowed: z.boolean().default(false),
  licenseName: z.string().trim().min(2).max(200).nullable().default(null),
  licenseUrl: httpUrl.nullable().default(null),
  termsUrl: httpUrl.nullable().default(null),
  termsReviewedAt: nullableDate.default(null),
  termsNotes: z.string().max(4000).nullable().default(null),
  attributionTemplate: z.string().max(200).refine((t) => t.includes('{source}'), 'Debe incluir {source}').default('Fuente: {source}'),
  retentionDays: z.number().int().min(1).max(365).default(30),
  minPollIntervalS: z.number().int().min(300, 'El intervalo mínimo es de 300 s (5 min)').default(900),
  enabled: z.boolean().default(false),
});

/** En un PATCH no se aplican valores por defecto: solo cambia lo que se envía. */
export const sourcePatchSchema = z
  .object({
    slug: sourceCreateSchema.shape.slug,
    name: sourceCreateSchema.shape.name,
    homepageUrl: httpUrl,
    kind: z.enum(['feed', 'guardian']),
    endpointUrl: httpUrl.nullable(),
    adapterConfig: z.record(z.string(), z.unknown()),
    apiKeyEnv: z.string().regex(/^[A-Z][A-Z0-9_]{2,60}$/).nullable(),
    language: z.string().regex(/^[a-z]{2}$/),
    contentPolicy: z.enum(['link_only', 'snippet', 'full_text']),
    maxExcerptChars: z.number().int().min(0).max(300),
    imagePolicy: z.enum(['none', 'licensed']),
    modificationsAllowed: z.boolean(),
    commercialUseAllowed: z.boolean(),
    licenseName: z.string().trim().min(2).max(200).nullable(),
    licenseUrl: httpUrl.nullable(),
    termsUrl: httpUrl.nullable(),
    termsReviewedAt: nullableDate,
    termsNotes: z.string().max(4000).nullable(),
    attributionTemplate: z.string().max(200).refine((t) => t.includes('{source}'), 'Debe incluir {source}'),
    retentionDays: z.number().int().min(1).max(365),
    minPollIntervalS: z.number().int().min(300),
    enabled: z.boolean(),
  })
  .partial()
  .strict();

export const reasonSchema = z.object({ reason: z.string().trim().min(5, 'Indica el motivo (mínimo 5 caracteres)').max(500) });

export const listQuerySchema = z.object({
  team: z.string().regex(/^[a-z0-9-]{1,80}$/).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().max(200).optional(),
});

export const uuidParam = z.object({ id: z.uuid() });

export function formatZodError(error: z.ZodError): { error: 'datos_no_validos'; message: string; fields: Record<string, string> } {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) fields[issue.path.join('.') || '_'] = issue.message;
  return { error: 'datos_no_validos', message: 'Revisa los datos enviados.', fields };
}

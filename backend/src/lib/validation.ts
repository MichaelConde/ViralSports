import { z } from 'zod';
import { AppError } from './errors.js';

export function parse<S extends z.ZodType>(schema: S, data: unknown): z.infer<S> {
  const result = schema.safeParse(data ?? {});
  if (!result.success) {
    throw new AppError(
      400,
      'VALIDATION_FAILED',
      'Datos no válidos',
      result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    );
  }
  return result.data;
}

export const Id = z.uuid();
export const IdParams = z.object({ id: z.uuid() });

/** Texto plano: se recorta, se normalizan saltos y se quitan caracteres de control. Nunca se interpreta HTML. */
export const plainText = (min: number, max: number) =>
  z
    .string()
    .transform((s) =>
      s
        .replace(/\r\n?/g, '\n')
        // eslint-disable-next-line no-control-regex
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
        .trim(),
    )
    .pipe(z.string().min(min).max(max));

export const HexColor = z.string().regex(/^#[0-9A-Fa-f]{6}$/);
export const MediaPath = z.string().regex(/^\/media\/[A-Za-z0-9/_.-]+$/, 'Solo imágenes subidas a este servicio');
export const HttpUrl = z.url({ protocol: /^https?$/ });

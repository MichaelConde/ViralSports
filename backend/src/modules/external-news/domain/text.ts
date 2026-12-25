import { decode } from 'he';

/**
 * Convierte HTML sindicado en texto plano. El resultado se guarda y se sirve como texto:
 * el cliente lo pinta con un widget de texto y nunca lo interpreta como HTML (RNF-11).
 */
export function htmlToText(input: string | null | undefined): string {
  if (!input) return '';
  let s = input
    .replace(/<(script|style|iframe|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|blockquote)\s*>/gi, '\n')
    .replace(/<[^>]*>/g, '');
  s = decode(s);
  return s
    .split('\n')
    .map((line) => line.replace(/[\s ]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Corta en el último límite de palabra antes de `max` y añade «…». */
export function truncateAtWord(text: string, max: number): string {
  if (max <= 0) return '';
  const chars = [...text];
  if (chars.length <= max) return text;
  const slice = chars.slice(0, max - 1).join('');
  const lastSpace = slice.search(/\s\S*$/);
  const cut = lastSpace > max * 0.6 ? slice.slice(0, lastSpace) : slice;
  return `${cut.replace(/[\s.,;:!?¡¿\-–—]+$/u, '')}…`;
}

const TRACKING_PARAMS = /^(utm_[a-z]+|fbclid|gclid|dclid|mc_cid|mc_eid|igshid|ocid|cmpid)$/i;

/** URL canónica http(s) sin parámetros de seguimiento ni fragmento. Devuelve null si no es válida. */
export function canonicalUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (url.username || url.password) return null;
  for (const key of [...url.searchParams.keys()]) {
    if (TRACKING_PARAMS.test(key)) url.searchParams.delete(key);
  }
  url.hash = '';
  return url.toString();
}

/** true si `host` es `blocked` o un subdominio suyo. */
export function hostIsBlocked(rawUrl: string, blockedHosts: readonly string[]): boolean {
  let host: string;
  try {
    host = new URL(rawUrl).hostname.toLowerCase().replace(/\.$/, '');
  } catch {
    return true;
  }
  return blockedHosts.some((b) => host === b || host.endsWith(`.${b}`));
}

/** Oculta claves y tokens en una URL antes de escribirla en un log o en la base (RNF-08). */
export function redactUrl(raw: string): string {
  try {
    const url = new URL(raw);
    for (const key of [...url.searchParams.keys()]) {
      if (/(api[-_]?key|key|token|secret|signature|sig|auth)/i.test(key)) {
        url.searchParams.set(key, 'REDACTED');
      }
    }
    return url.toString();
  } catch {
    return '[url no válida]';
  }
}

/** Minúsculas y sin tildes, para comparar nombres de equipo. */
export function foldForMatch(s: string): string {
  return s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}

/** Segunda red de seguridad para mensajes de error: oculta pares clave=valor sensibles. */
export function redactSecretsInText(message: string): string {
  return message.replace(/((?:api[-_]?key|apikey|token|secret|key)=)[^&\s"']+/gi, '$1REDACTED');
}

import robotsParser from 'robots-parser';
import { hostIsBlocked, redactUrl } from '../domain/text.js';
import { FetchPolicyError, HttpStatusError } from './errors.js';

export type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

export interface PoliteFetcherOptions {
  userAgent: string;
  blockedHosts: readonly string[];
  fetchFn?: FetchFn;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  timeoutMs?: number;
  maxBytes?: number;
  /** Separación mínima entre dos peticiones al mismo host. robots.txt puede pedir más. */
  minHostSpacingMs?: number;
  robotsTtlMs?: number;
}

export interface GetOptions {
  etag?: string | null;
  lastModified?: string | null;
  accept?: string;
  /** Feeds públicos: true. APIs con contrato y clave: false (las rige su contrato, no robots.txt). */
  checkRobots: boolean;
}

export type GetResult =
  | { status: 'not_modified'; httpStatus: 304 }
  | { status: 'ok'; httpStatus: number; text: string; etag: string | null; lastModified: string | null };

interface RobotsEntry {
  expiresAt: number;
  isAllowed: (url: string) => boolean;
  crawlDelayMs: number;
}

/**
 * Cliente HTTP cortés: se identifica, respeta robots.txt y Crawl-delay, espacia las peticiones
 * por host, usa GET condicional, limita tamaño y tiempo, y nunca escribe claves en los errores.
 * Cuenta las peticiones salientes para dejar evidencia del consumo.
 */
export class PoliteFetcher {
  private readonly fetchFn: FetchFn;
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly timeoutMs: number;
  private readonly maxBytes: number;
  private readonly minHostSpacingMs: number;
  private readonly robotsTtlMs: number;
  private readonly robots = new Map<string, RobotsEntry>();
  private readonly nextSlotByHost = new Map<string, number>();
  private requestCount = 0;

  constructor(private readonly opts: PoliteFetcherOptions) {
    this.fetchFn = opts.fetchFn ?? ((input, init) => fetch(input, init));
    this.now = opts.now ?? Date.now;
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.timeoutMs = opts.timeoutMs ?? 10_000;
    this.maxBytes = opts.maxBytes ?? 2 * 1024 * 1024;
    this.minHostSpacingMs = opts.minHostSpacingMs ?? 2_000;
    this.robotsTtlMs = opts.robotsTtlMs ?? 24 * 3_600_000;
  }

  /** Peticiones salientes desde que se creó el cliente (incluye robots.txt). */
  get requestsMade(): number {
    return this.requestCount;
  }

  async get(rawUrl: string, options: GetOptions): Promise<GetResult> {
    const url = this.assertFetchable(rawUrl);
    let crawlDelayMs = 0;
    if (options.checkRobots) {
      const robots = await this.robotsFor(url);
      if (!robots.isAllowed(url.toString())) {
        throw new FetchPolicyError(`robots.txt no permite leer ${redactUrl(url.toString())}`, 'robots');
      }
      crawlDelayMs = robots.crawlDelayMs;
    }

    const headers: Record<string, string> = {
      'user-agent': this.opts.userAgent,
      accept: options.accept ?? '*/*',
    };
    if (options.etag) headers['if-none-match'] = options.etag;
    if (options.lastModified) headers['if-modified-since'] = options.lastModified;

    const res = await this.request(url, headers, crawlDelayMs);
    if (res.status === 304) {
      await res.body?.cancel();
      return { status: 'not_modified', httpStatus: 304 };
    }
    if (!res.ok) {
      await res.body?.cancel();
      throw new HttpStatusError(res.status, redactUrl(url.toString()), parseRetryAfter(res.headers.get('retry-after'), this.now()));
    }
    const text = await this.readCapped(res, url);
    return {
      status: 'ok',
      httpStatus: res.status,
      text,
      etag: res.headers.get('etag'),
      lastModified: res.headers.get('last-modified'),
    };
  }

  private assertFetchable(rawUrl: string): URL {
    let url: URL;
    try {
      url = new URL(rawUrl);
    } catch {
      throw new FetchPolicyError('URL no válida', 'scheme');
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
      throw new FetchPolicyError('Solo se permiten URLs http(s)', 'scheme');
    }
    if (hostIsBlocked(url.toString(), this.opts.blockedHosts)) {
      throw new FetchPolicyError(`El host ${url.hostname} está bloqueado por configuración`, 'blocked_host');
    }
    return url;
  }

  private async request(url: URL, headers: Record<string, string>, crawlDelayMs: number): Promise<Response> {
    await this.waitForHostSlot(url.host, crawlDelayMs);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      this.requestCount += 1;
      return await this.fetchFn(url.toString(), { headers, redirect: 'follow', signal: controller.signal });
    } catch (err) {
      const reason = controller.signal.aborted ? 'tiempo de espera agotado' : 'error de red';
      throw new Error(`No se pudo leer ${redactUrl(url.toString())}: ${reason}`, { cause: err });
    } finally {
      clearTimeout(timer);
    }
  }

  private async waitForHostSlot(host: string, crawlDelayMs: number): Promise<void> {
    const spacing = Math.max(this.minHostSpacingMs, Math.min(crawlDelayMs, 60_000));
    const now = this.now();
    const slot = Math.max(now, this.nextSlotByHost.get(host) ?? 0);
    this.nextSlotByHost.set(host, slot + spacing);
    if (slot > now) await this.sleep(slot - now);
  }

  private async robotsFor(url: URL): Promise<RobotsEntry> {
    const cached = this.robots.get(url.origin);
    if (cached && cached.expiresAt > this.now()) return cached;

    const robotsUrl = `${url.origin}/robots.txt`;
    let entry: RobotsEntry;
    try {
      const res = await this.request(new URL(robotsUrl), { 'user-agent': this.opts.userAgent, accept: 'text/plain' }, 0);
      if (res.ok) {
        const body = await this.readCapped(res, new URL(robotsUrl));
        const parsed = robotsParser(robotsUrl, body);
        const ua = this.opts.userAgent;
        entry = {
          expiresAt: this.now() + this.robotsTtlMs,
          // undefined = URL de otro origen; se trata como no permitida.
          isAllowed: (u) => parsed.isAllowed(u, ua) === true,
          crawlDelayMs: (parsed.getCrawlDelay(ua) ?? 0) * 1000,
        };
      } else if (res.status >= 400 && res.status < 500 && res.status !== 429) {
        // RFC 9309 §2.3.1.3: robots.txt inaccesible (4xx) → se puede leer.
        await res.body?.cancel();
        entry = { expiresAt: this.now() + this.robotsTtlMs, isAllowed: () => true, crawlDelayMs: 0 };
      } else {
        // 5xx o 429: se asume que no se permite nada y se reintenta en una hora.
        await res.body?.cancel();
        entry = { expiresAt: this.now() + 3_600_000, isAllowed: () => false, crawlDelayMs: 0 };
      }
    } catch {
      entry = { expiresAt: this.now() + 3_600_000, isAllowed: () => false, crawlDelayMs: 0 };
    }
    this.robots.set(url.origin, entry);
    return entry;
  }

  private async readCapped(res: Response, url: URL): Promise<string> {
    const declared = Number(res.headers.get('content-length') ?? '0');
    if (declared > this.maxBytes) {
      await res.body?.cancel();
      throw new FetchPolicyError(`Respuesta demasiado grande en ${redactUrl(url.toString())}`, 'too_large');
    }
    if (!res.body) return '';
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > this.maxBytes) {
        await reader.cancel();
        throw new FetchPolicyError(`Respuesta demasiado grande en ${redactUrl(url.toString())}`, 'too_large');
      }
      chunks.push(value);
    }
    return new TextDecoder('utf-8').decode(Buffer.concat(chunks));
  }
}

function parseRetryAfter(value: string | null, nowMs: number): number | null {
  if (!value) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, Math.round(seconds));
  const date = Date.parse(value);
  return Number.isNaN(date) ? null : Math.max(0, Math.round((date - nowMs) / 1000));
}

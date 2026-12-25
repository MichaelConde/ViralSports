export class FetchPolicyError extends Error {
  constructor(message: string, readonly code: 'robots' | 'blocked_host' | 'scheme' | 'too_large' | 'config') {
    super(message);
    this.name = 'FetchPolicyError';
  }
}

export class HttpStatusError extends Error {
  constructor(
    readonly status: number,
    readonly safeUrl: string,
    readonly retryAfterS: number | null,
  ) {
    super(`El origen respondió ${status} para ${safeUrl}`);
    this.name = 'HttpStatusError';
  }
}

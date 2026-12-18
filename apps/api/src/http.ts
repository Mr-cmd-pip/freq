export type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

export class HttpError extends Error {
  /** `reason`: the upstream's machine-readable 429 reason (Spotify sends QUOTA_EXCEEDED when the app's quota is used up). */
  reason?: string;
  constructor(public status: number, message: string, public retryAfterMs?: number) { super(message); }
}

export interface HttpOptions {
  fetch?: FetchFn;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  userAgent?: string;
  maxRetries?: number;
  baseDelayMs?: number;
  /** Minimum gap between request starts (MusicBrainz: 1100). */
  minIntervalMs?: number;
  concurrency?: number;
  /** If a 429 asks us to wait longer than this, fail fast (the caller gets the Retry-After) instead of holding the request open. */
  maxRetryAfterMs?: number;
}

/**
 * Per-host request lane: bounded concurrency, optional spacing between requests, and exponential backoff
 * (honouring Retry-After) on 429 / 5xx / network failures. Other 4xx fail immediately.
 * Create one instance per upstream so each gets its own queue.
 */
export class Http {
  private o: Required<Omit<HttpOptions, 'userAgent'>> & { userAgent?: string };
  private active = 0;
  private waiters: Array<() => void> = [];
  private nextStart = 0;

  constructor(opts: HttpOptions = {}) {
    this.o = {
      fetch: opts.fetch ?? ((u, i) => fetch(u, i)),
      sleep: opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms))),
      now: opts.now ?? Date.now,
      userAgent: opts.userAgent,
      maxRetries: opts.maxRetries ?? 3,
      baseDelayMs: opts.baseDelayMs ?? 400,
      minIntervalMs: opts.minIntervalMs ?? 0,
      concurrency: opts.concurrency ?? 4,
      maxRetryAfterMs: opts.maxRetryAfterMs ?? 10_000,
    };
  }

  private async acquire() {
    while (this.active >= this.o.concurrency) await new Promise<void>((r) => this.waiters.push(r));
    this.active++;
    // reserve the next start slot synchronously so concurrent callers queue behind each other
    const start = Math.max(this.o.now(), this.nextStart);
    this.nextStart = start + this.o.minIntervalMs;
    const wait = start - this.o.now();
    if (wait > 0) await this.o.sleep(wait);
  }
  private release() { this.active--; this.waiters.shift()?.(); }

  /** For calls whose success response has no body (e.g. Spotify's 204 player commands). */
  async send(url: string, init: RequestInit = {}): Promise<void> { await this.json(url, init, false); }

  async json<T>(url: string, init: RequestInit = {}, parse = true): Promise<T> {
    const headers = { Accept: 'application/json', ...(this.o.userAgent ? { 'User-Agent': this.o.userAgent } : {}), ...(init.headers as Record<string, string> | undefined) };
    let lastErr: unknown;
    for (let attempt = 0; attempt <= this.o.maxRetries; attempt++) {
      await this.acquire();
      try {
        const res = await this.o.fetch(url, { ...init, headers });
        if (res.ok) return (parse ? await res.json() : undefined) as T;
        const ra = Number(res.headers.get('retry-after'));
        const err = new HttpError(res.status, `${res.status} ${res.statusText} from ${new URL(url).host}`, ra > 0 ? ra * 1000 : undefined);
        if (res.status === 429) err.reason = await res.json().then((b: { reason?: string } | null) => b?.reason, () => undefined);
        if (err.reason === 'QUOTA_EXCEEDED') throw err; // quota, not a burst: retrying only burns more of it
        if (res.status !== 429 && res.status < 500) throw err; // not retryable
        if ((err.retryAfterMs ?? 0) > this.o.maxRetryAfterMs) throw err;
        lastErr = err;
      } catch (e) {
        if (e instanceof HttpError && (e.reason === 'QUOTA_EXCEEDED' || (e.status !== 429 && e.status < 500) || (e.retryAfterMs ?? 0) > this.o.maxRetryAfterMs)) throw e;
        lastErr = e instanceof HttpError ? e : new HttpError(0, `network error: ${(e as Error).message}`);
      } finally { this.release(); }
      if (attempt < this.o.maxRetries) {
        const e = lastErr as HttpError;
        await this.o.sleep(e.retryAfterMs ?? this.o.baseDelayMs * 2 ** attempt);
      }
    }
    throw lastErr;
  }
}

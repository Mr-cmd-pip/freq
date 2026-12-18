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
  /** 0..1, for backoff jitter (tests pass a constant). */
  random?: () => number;
  userAgent?: string;
  maxRetries?: number;
  baseDelayMs?: number;
  /** Minimum gap between request starts (MusicBrainz: 1100). */
  minIntervalMs?: number;
  concurrency?: number;
  /** If a 429 asks us to wait longer than this, fail fast (the caller gets the Retry-After) instead of holding the request open. */
  maxRetryAfterMs?: number;
  /** A request slot not released within this long is presumed leaked and reclaimed. */
  leaseMs?: number;
}

/**
 * Per-host request lane: bounded concurrency, optional spacing between requests, and exponential backoff
 * (honouring Retry-After) on 429 / 5xx / network failures. Other 4xx fail immediately.
 * Create one instance per upstream so each gets its own queue.
 */
export class Http {
  private o: Required<Omit<HttpOptions, 'userAgent'>> & { userAgent?: string };
  /** Slots in use. On Workers a cancelled request (e.g. the user typed on and the browser aborted the search) never runs `finally`, so slots can leak; they expire after `leaseMs` instead of wedging the lane for the whole isolate. */
  private leases: Array<{ at: number }> = [];
  private waiters: Array<() => void> = [];
  private nextStart = 0;

  constructor(opts: HttpOptions = {}) {
    this.o = {
      fetch: opts.fetch ?? ((u, i) => fetch(u, i)),
      sleep: opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms))),
      now: opts.now ?? Date.now,
      random: opts.random ?? Math.random,
      userAgent: opts.userAgent,
      maxRetries: opts.maxRetries ?? 3,
      baseDelayMs: opts.baseDelayMs ?? 400,
      minIntervalMs: opts.minIntervalMs ?? 0,
      concurrency: opts.concurrency ?? 4,
      maxRetryAfterMs: opts.maxRetryAfterMs ?? 10_000,
      leaseMs: opts.leaseMs ?? 30_000,
    };
  }

  private async acquire() {
    for (;;) {
      this.leases = this.leases.filter((l) => Date.now() - l.at < this.o.leaseMs);
      if (this.leases.length < this.o.concurrency) break;
      let t: ReturnType<typeof setTimeout>;   // wake on release, or re-check expiry periodically
      await Promise.race([new Promise<void>((r) => this.waiters.push(r)), new Promise<void>((r) => { t = setTimeout(r, Math.min(1000, this.o.leaseMs)); })]).finally(() => clearTimeout(t));
    }
    const lease = { at: Date.now() };
    this.leases.push(lease);
    // reserve the next start slot synchronously so concurrent callers queue behind each other
    const start = Math.max(this.o.now(), this.nextStart);
    this.nextStart = start + this.o.minIntervalMs;
    const wait = start - this.o.now();
    if (wait > 0) await this.o.sleep(wait);
    return lease;
  }
  private release(lease: { at: number }) { this.leases = this.leases.filter((l) => l !== lease); this.waiters.shift()?.(); }

  /** For calls whose success response has no body (e.g. Spotify's 204 player commands). */
  async send(url: string, init: RequestInit = {}): Promise<void> { await this.json(url, init, false); }

  async json<T>(url: string, init: RequestInit = {}, parse = true): Promise<T> {
    const headers = { Accept: 'application/json', ...(this.o.userAgent ? { 'User-Agent': this.o.userAgent } : {}), ...(init.headers as Record<string, string> | undefined) };
    let lastErr: unknown;
    const signal = init.signal ?? undefined, aborted = () => new DOMException('The operation was aborted', 'AbortError');
    for (let attempt = 0; attempt <= this.o.maxRetries; attempt++) {
      if (signal?.aborted) throw aborted();
      const lease = await this.acquire();
      try {
        if (signal?.aborted) throw aborted();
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
        if (signal?.aborted || (e as Error)?.name === 'AbortError') throw signal?.aborted ? aborted() : e;   // cancelled: stop, never retry
        if (e instanceof HttpError && (e.reason === 'QUOTA_EXCEEDED' || (e.status !== 429 && e.status < 500) || (e.retryAfterMs ?? 0) > this.o.maxRetryAfterMs)) throw e;
        lastErr = e instanceof HttpError ? e : new HttpError(0, `network error: ${(e as Error).message}`);
      } finally { this.release(lease); }
      if (attempt < this.o.maxRetries) {
        const e = lastErr as HttpError;
        // Retry-After is honoured exactly; our own backoff is exponential with ±25% jitter so concurrent callers don't retry in lockstep.
        await this.o.sleep(e.retryAfterMs ?? Math.round(this.o.baseDelayMs * 2 ** attempt * (0.75 + 0.5 * this.o.random())));
        if (signal?.aborted) throw aborted();
      }
    }
    throw lastErr;
  }
}

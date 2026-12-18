import type { ProviderError, ProviderId, ProviderStatus } from '@freq/shared';
import { HttpError } from './http';

export class ProviderTimeout extends Error { constructor(public provider: ProviderId, ms: number) { super(`${provider} did not answer within ${Math.round(ms / 1000)}s`); } }
export class CircuitOpen extends Error { constructor(public provider: ProviderId, public retryAfterMs: number) { super(`${provider} is temporarily paused after repeated failures`); } }

export interface GuardOptions {
  /** Per-call ceiling. A slow provider must never hold the whole search open. */
  timeoutMs?: number;
  /** Consecutive provider-side failures before the circuit opens. */
  failureThreshold?: number;
  /** How long an opened circuit stays open (a longer Retry-After wins). One probe is let through afterwards. */
  openMs?: number;
  now?: () => number;
}
interface State { failures: number; openUntil: number; probing: boolean; ok: number; fail: number; lastError?: string; lastOkAt?: number; lastLatencyMs?: number }

/** Failures that say "the provider is unwell" (and should count toward opening the circuit). A 404 or 400 says nothing about health. */
const isProviderSide = (e: unknown) => e instanceof ProviderTimeout || (e instanceof HttpError && (e.status === 0 || e.status === 429 || e.status >= 500)) || (!(e instanceof HttpError) && !(e instanceof CircuitOpen) && e instanceof Error && !/not found/i.test(e.message));

/**
 * Wraps provider calls with: a timeout, a circuit breaker (closed -> open -> one probe -> closed), in-flight de-duplication of identical
 * calls, and health bookkeeping for a status endpoint. State is per Worker isolate, so it is best-effort protection, not a global limit;
 * the provider-specific rate limits and Retry-After handling live in each provider's `Http` lane.
 */
export class ProviderGuard {
  private s = new Map<ProviderId, State>();
  private inflight = new Map<string, Promise<unknown>>();
  private o: Required<GuardOptions>;
  constructor(o: GuardOptions = {}) { this.o = { timeoutMs: o.timeoutMs ?? 8000, failureThreshold: o.failureThreshold ?? 4, openMs: o.openMs ?? 30_000, now: o.now ?? Date.now }; }
  private st(p: ProviderId): State { let v = this.s.get(p); if (!v) this.s.set(p, v = { failures: 0, openUntil: 0, probing: false, ok: 0, fail: 0 }); return v; }

  async run<T>(provider: ProviderId, key: string, fn: () => Promise<T>, opts: { signal?: AbortSignal; timeoutMs?: number } = {}): Promise<T> {
    const st = this.st(provider), now = this.o.now();
    if (st.openUntil > now) throw new CircuitOpen(provider, st.openUntil - now);
    if (st.openUntil && st.openUntil <= now) { if (st.probing) throw new CircuitOpen(provider, 1000); st.probing = true; }   // half-open: exactly one probe
    const k = `${provider}|${key}`;
    let p = this.inflight.get(k) as Promise<T> | undefined;
    if (!p) {
      p = this.exec(provider, st, fn, opts.timeoutMs ?? this.o.timeoutMs).finally(() => this.inflight.delete(k));
      this.inflight.set(k, p);
    }
    // The caller's own abort only stops *this caller* waiting; shared in-flight work continues for others.
    return opts.signal ? Promise.race([p, new Promise<never>((_, rej) => { if (opts.signal!.aborted) rej(new DOMException('aborted', 'AbortError')); else opts.signal!.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError')), { once: true }); })]) : p;
  }

  private async exec<T>(provider: ProviderId, st: State, fn: () => Promise<T>, timeoutMs: number): Promise<T> {
    const t0 = this.o.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const v = await Promise.race([fn(), new Promise<never>((_, rej) => { timer = setTimeout(() => rej(new ProviderTimeout(provider, timeoutMs)), timeoutMs); })]);
      st.ok++; st.failures = 0; st.openUntil = 0; st.probing = false; st.lastOkAt = this.o.now(); st.lastLatencyMs = this.o.now() - t0; st.lastError = undefined;
      return v;
    } catch (e) {
      st.probing = false;
      if (isProviderSide(e)) {
        st.fail++; st.failures++; st.lastError = (e as Error).message;
        const ra = e instanceof HttpError ? e.retryAfterMs ?? 0 : 0;
        if (st.failures >= this.o.failureThreshold || ra > 0) st.openUntil = this.o.now() + Math.max(this.o.openMs, ra);
      }
      throw e;
    } finally { clearTimeout(timer); }
  }

  status(provider: ProviderId, label: string, playback: ProviderStatus['playback']): ProviderStatus {
    const st = this.st(provider), now = this.o.now();
    const open = st.openUntil > now;
    return { provider, label, playback, state: open ? 'down' : st.failures > 0 ? 'degraded' : st.ok + st.fail === 0 ? 'idle' : 'ok', lastError: st.lastError, lastOkAt: st.lastOkAt, lastLatencyMs: st.lastLatencyMs, retryAfterMs: open ? st.openUntil - now : undefined };
  }
}

/** One structured error shape for every failure, so the UI can explain it and tests can assert on it. */
export function toProviderError(provider: ProviderId, e: unknown, stale = false): ProviderError {
  if (e instanceof CircuitOpen) return { provider, code: 'circuit_open', retryAfterMs: e.retryAfterMs, message: `${provider} is paused for a moment after repeated failures`, stale };
  if (e instanceof ProviderTimeout) return { provider, code: 'timeout', message: `${provider} is slow right now`, stale };
  if (e instanceof HttpError) {
    const status = e.status || undefined;
    if (e.status === 429) return { provider, status, code: 'rate_limited', retryAfterMs: e.retryAfterMs, message: `${provider} is rate-limiting us, try again shortly`, stale };
    if (e.status === 403 || e.status === 401) return { provider, status, code: 'refused', message: `${provider} refused the request (${e.status})`, stale };
    if (e.status >= 500 || e.status === 0) return { provider, status, code: 'unavailable', message: `${provider} is unavailable (${e.status || 'network'})`, stale };
  }
  return { provider, code: 'error', message: (e as Error).message, stale };
}

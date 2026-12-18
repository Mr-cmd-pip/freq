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
const abortError = () => new DOMException('The operation was aborted', 'AbortError');
interface Flight<T> { promise: Promise<T>; ctrl: AbortController; consumers: number }
/** A cancelled request says nothing about the provider's health, so it never counts toward opening the circuit. */
const isProviderSide = (e: unknown) => (e as { name?: string } | null)?.name !== 'AbortError' && (e instanceof ProviderTimeout || (e instanceof HttpError && (e.status === 0 || e.status === 429 || e.status >= 500)) || (!(e instanceof HttpError) && !(e instanceof CircuitOpen) && e instanceof Error && !/not found/i.test(e.message)));

/**
 * Wraps provider calls with: a timeout, a circuit breaker (closed -> open -> one probe -> closed), in-flight de-duplication of identical
 * calls, and health bookkeeping for a status endpoint. State is per Worker isolate, so it is best-effort protection, not a global limit;
 * the provider-specific rate limits and Retry-After handling live in each provider's `Http` lane.
 */
export class ProviderGuard {
  private s = new Map<ProviderId, State>();
  private inflight = new Map<string, Flight<unknown>>();
  private o: Required<GuardOptions>;
  constructor(o: GuardOptions = {}) { this.o = { timeoutMs: o.timeoutMs ?? 8000, failureThreshold: o.failureThreshold ?? 4, openMs: o.openMs ?? 30_000, now: o.now ?? Date.now }; }
  private st(p: ProviderId): State { let v = this.s.get(p); if (!v) this.s.set(p, v = { failures: 0, openUntil: 0, probing: false, ok: 0, fail: 0 }); return v; }

  /**
   * `fn` receives a signal that is aborted when the call's last consumer has gone, or on timeout, so the upstream request really stops.
   * Identical in-flight calls share one upstream request; each caller counts as a consumer, and the shared request is cancelled only when none remain.
   */
  async run<T>(provider: ProviderId, key: string, fn: (signal: AbortSignal) => Promise<T>, opts: { signal?: AbortSignal; timeoutMs?: number } = {}): Promise<T> {
    const st = this.st(provider), now = this.o.now();
    if (opts.signal?.aborted) throw abortError();
    if (st.openUntil > now) throw new CircuitOpen(provider, st.openUntil - now);
    if (st.openUntil && st.openUntil <= now) { if (st.probing) throw new CircuitOpen(provider, 1000); st.probing = true; }   // half-open: exactly one probe
    const k = `${provider}|${key}`;
    let f = this.inflight.get(k) as Flight<T> | undefined;
    if (!f) {
      const ctrl = new AbortController(), cur: Flight<T> = { ctrl, consumers: 0, promise: undefined as never };
      cur.promise = this.exec(provider, st, () => fn(ctrl.signal), opts.timeoutMs ?? this.o.timeoutMs, ctrl).finally(() => { if (this.inflight.get(k) === cur) this.inflight.delete(k); });
      cur.promise.catch(() => {});   // consumers handle the error; this keeps an abandoned (cancelled) flight from being an unhandled rejection
      this.inflight.set(k, cur); f = cur;
    }
    const flight = f; flight.consumers++;
    let left = false;
    const leave = () => { if (!left) { left = true; if (--flight.consumers === 0) flight.ctrl.abort(abortError()); } };
    const sig = opts.signal;
    if (!sig) return flight.promise.finally(leave);
    return new Promise<T>((resolve, reject) => {
      const onAbort = () => { leave(); reject(abortError()); };
      sig.addEventListener('abort', onAbort, { once: true });
      flight.promise.then(resolve, reject).finally(() => { sig.removeEventListener('abort', onAbort); leave(); });
    });
  }

  private async exec<T>(provider: ProviderId, st: State, fn: () => Promise<T>, timeoutMs: number, ctrl: AbortController): Promise<T> {
    const t0 = this.o.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const v = await Promise.race([fn(), new Promise<never>((_, rej) => { timer = setTimeout(() => { const e = new ProviderTimeout(provider, timeoutMs); rej(e); ctrl.abort(e); }, timeoutMs); })]);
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

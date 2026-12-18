import { describe, expect, it } from 'vitest';
import { HttpError } from '../src/http';
import { CircuitOpen, ProviderGuard, ProviderTimeout, toProviderError } from '../src/reliability';

const clock = () => { let t = 1_000_000; return { now: () => t, tick: (ms: number) => { t += ms; } }; };
const never = () => new Promise<never>(() => {});

describe('ProviderGuard', () => {
  it('times out a slow provider without waiting for it', async () => {
    const g = new ProviderGuard({ timeoutMs: 20 });
    await expect(g.run('jamendo', 'k', never)).rejects.toBeInstanceOf(ProviderTimeout);
  });
  it('de-duplicates identical in-flight calls and runs again afterwards', async () => {
    const g = new ProviderGuard(); let n = 0, release!: () => void;
    const slow = () => { n++; return new Promise<string>((r) => { release = () => r('x'); }); };
    const a = g.run('jamendo', 'q', slow), b = g.run('jamendo', 'q', slow);
    release(); expect(await Promise.all([a, b])).toEqual(['x', 'x']); expect(n).toBe(1);
    await g.run('jamendo', 'q', async () => { n++; return 'y'; }); expect(n).toBe(2);
  });
  it('different keys and different providers never share work', async () => {
    const g = new ProviderGuard(); let n = 0; const f = async () => ++n;
    await Promise.all([g.run('jamendo', 'a', f), g.run('jamendo', 'b', f), g.run('audius', 'a', f)]); expect(n).toBe(3);
  });
  it('opens after repeated provider-side failures, then recovers through a single probe', async () => {
    const c = clock(), g = new ProviderGuard({ failureThreshold: 3, openMs: 30_000, now: c.now });
    const boom = async () => { throw new HttpError(503, 'down'); };
    for (let i = 0; i < 3; i++) await expect(g.run('jamendo', `k${i}`, boom)).rejects.toMatchObject({ status: 503 });
    expect(g.status('jamendo', 'Jamendo', 'full').state).toBe('down');
    let called = 0;
    await expect(g.run('jamendo', 'k', async () => { called++; return 1; })).rejects.toBeInstanceOf(CircuitOpen);
    expect(called).toBe(0);                                   // while open the provider is not even called
    c.tick(30_001);
    await expect(g.run('jamendo', 'probe', boom)).rejects.toMatchObject({ status: 503 });   // failed probe re-opens
    await expect(g.run('jamendo', 'k', async () => 1)).rejects.toBeInstanceOf(CircuitOpen);
    c.tick(30_001);
    expect(await g.run('jamendo', 'probe2', async () => 'up')).toBe('up');                    // successful probe closes it
    expect(g.status('jamendo', 'Jamendo', 'full')).toMatchObject({ state: 'ok', lastError: undefined });
  });
  it('lets only one probe through while half-open', async () => {
    const c = clock(), g = new ProviderGuard({ failureThreshold: 1, openMs: 1000, now: c.now });
    await expect(g.run('audius', 'a', async () => { throw new HttpError(500, 'x'); })).rejects.toBeTruthy();
    c.tick(1001);
    let release!: () => void;
    const probe = g.run('audius', 'p', () => new Promise<number>((r) => { release = () => r(1); }));
    await expect(g.run('audius', 'other', async () => 2)).rejects.toBeInstanceOf(CircuitOpen);
    release(); await probe;
  });
  it('404/400 say nothing about health and never open the circuit', async () => {
    const g = new ProviderGuard({ failureThreshold: 2 });
    for (let i = 0; i < 5; i++) await expect(g.run('jamendo', `k${i}`, async () => { throw new HttpError(404, 'nf'); })).rejects.toBeTruthy();
    expect(g.status('jamendo', 'Jamendo', 'full').state).toBe('idle');
    expect(await g.run('jamendo', 'ok', async () => 1)).toBe(1);
  });
  it('a 429 with Retry-After opens the circuit for at least that long', async () => {
    const c = clock(), g = new ProviderGuard({ openMs: 1000, now: c.now });
    await expect(g.run('jamendo', 'a', async () => { throw new HttpError(429, 'slow down', 60_000); })).rejects.toBeTruthy();
    expect(g.status('jamendo', 'Jamendo', 'full')).toMatchObject({ state: 'down', retryAfterMs: 60_000 });
    c.tick(30_000); await expect(g.run('jamendo', 'b', async () => 1)).rejects.toBeInstanceOf(CircuitOpen);
  });
  it('a caller that aborts stops waiting but does not cancel shared work', async () => {
    const g = new ProviderGuard(); const ac = new AbortController(); let release!: () => void; let done = false;
    const work = () => new Promise<number>((r) => { release = () => { done = true; r(1); }; });
    const waiting = g.run('jamendo', 'q', work, { signal: ac.signal });
    const other = g.run('jamendo', 'q', work);
    ac.abort(); await expect(waiting).rejects.toMatchObject({ name: 'AbortError' });
    release(); expect(await other).toBe(1); expect(done).toBe(true);
  });
  it('records health: latency, last success, last error', async () => {
    const c = clock(), g = new ProviderGuard({ now: c.now });
    await g.run('jamendo', 'a', async () => { c.tick(120); return 1; });
    expect(g.status('jamendo', 'Jamendo', 'full')).toMatchObject({ state: 'ok', lastLatencyMs: 120, lastOkAt: c.now() });
    await expect(g.run('jamendo', 'b', async () => { throw new HttpError(500, 'oops'); })).rejects.toBeTruthy();
    expect(g.status('jamendo', 'Jamendo', 'full')).toMatchObject({ state: 'degraded', lastError: 'oops' });
  });
});

describe('toProviderError (structured)', () => {
  it.each([
    [new HttpError(429, 'x', 5000), { code: 'rate_limited', status: 429, retryAfterMs: 5000 }],
    [new HttpError(403, 'x'), { code: 'refused', status: 403 }],
    [new HttpError(503, 'x'), { code: 'unavailable', status: 503 }],
    [new HttpError(0, 'network error: x'), { code: 'unavailable' }],
    [new ProviderTimeout('jamendo', 8000), { code: 'timeout' }],
    [new CircuitOpen('jamendo', 12_000), { code: 'circuit_open', retryAfterMs: 12_000 }],
    [new Error('weird'), { code: 'error', message: 'weird' }],
  ])('%#', (e, want) => { expect(toProviderError('jamendo', e)).toMatchObject({ provider: 'jamendo', ...want }); });
});

import { describe, expect, it, vi } from 'vitest';
import { Http, HttpError, type FetchFn } from '../src/http';

const res = (status: number, body: unknown = {}, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers });

describe('Http', () => {
  it('a slot leaked by a cancelled request (never released) is reclaimed instead of hanging the lane forever', async () => {
    let n = 0;
    const http = new Http({ concurrency: 1, leaseMs: 40, fetch: async () => (n++ === 0 ? new Promise<Response>(() => {}) : new Response('{"ok":1}')) });
    void http.json('https://x.test/a');                       // never settles, like a request the runtime cancelled mid-flight
    await expect(http.json('https://x.test/b')).resolves.toEqual({ ok: 1 });   // would hang without lease expiry
  });

  it('retries 429 then 500 with exponential backoff, honouring Retry-After', async () => {
    const f = vi.fn<FetchFn>()
      .mockResolvedValueOnce(res(429, {}, { 'retry-after': '2' }))
      .mockResolvedValueOnce(res(500))
      .mockResolvedValueOnce(res(200, { ok: 1 }));
    const sleeps: number[] = [];
    const http = new Http({ fetch: f, sleep: async (ms) => void sleeps.push(ms), baseDelayMs: 100, random: () => 0.5 });
    await expect(http.json('https://x.test/a')).resolves.toEqual({ ok: 1 });
    expect(sleeps).toEqual([2000, 200]);   // Retry-After exactly; then base*2^1 with neutral jitter
  });
  it('backoff jitter stays within ±25% of the exponential delay', async () => {
    for (const [r, lo, hi] of [[0, 150, 150], [1, 250, 250]] as const) {
      const f = vi.fn<FetchFn>().mockResolvedValueOnce(res(500)).mockResolvedValueOnce(res(200, {}));
      const sleeps: number[] = [];
      await new Http({ fetch: f, sleep: async (ms) => void sleeps.push(ms), baseDelayMs: 200, random: () => r }).json('https://x.test/a');
      expect(sleeps[0]).toBeGreaterThanOrEqual(lo); expect(sleeps[0]).toBeLessThanOrEqual(hi);
    }
  });
  it('does not retry 4xx other than 429', async () => {
    const f = vi.fn<FetchFn>().mockResolvedValue(res(403));
    const http = new Http({ fetch: f, sleep: async () => {} });
    await expect(http.json('https://x.test/a')).rejects.toMatchObject({ status: 403 });
    expect(f).toHaveBeenCalledTimes(1);
  });
  it('gives up after maxRetries and surfaces the status', async () => {
    const f = vi.fn<FetchFn>().mockImplementation(async () => res(503));
    const http = new Http({ fetch: f, sleep: async () => {}, maxRetries: 2 });
    await expect(http.json('https://x.test/a')).rejects.toBeInstanceOf(HttpError);
    expect(f).toHaveBeenCalledTimes(3);
  });
  it('spaces request starts by minIntervalMs (MusicBrainz 1 req/s lane)', async () => {
    const sleeps: number[] = [];   // virtual clock frozen at 0: each queued request must wait for its own slot, 60 ms apart
    const http = new Http({ fetch: async () => res(200), minIntervalMs: 60, now: () => 0, sleep: async (ms) => void sleeps.push(ms) });
    await Promise.all([http.json('https://x.test/1'), http.json('https://x.test/2'), http.json('https://x.test/3')]);
    expect(sleeps.sort((a, b) => a - b)).toEqual([60, 120]);   // the first starts immediately
  });
  it('fails fast (with Retry-After) instead of sleeping when a 429 asks for a long wait', async () => {
    const f = vi.fn<FetchFn>().mockResolvedValue(res(429, {}, { 'retry-after': '120' }));
    const sleeps: number[] = [];
    const http = new Http({ fetch: f, sleep: async (ms) => void sleeps.push(ms) });
    await expect(http.json('https://x.test/a')).rejects.toMatchObject({ status: 429, retryAfterMs: 120_000 });
    expect(f).toHaveBeenCalledTimes(1); expect(sleeps).toEqual([]);
  });
});

describe('Http and AbortSignal', () => {
  it('passes the signal to fetch, and an aborted request is not retried or wrapped as a network error', async () => {
    let n = 0; const c = new AbortController();
    const http = new Http({ fetch: async (_u, init) => { n++; expect(init?.signal).toBe(c.signal); c.abort(); throw new DOMException('x', 'AbortError'); }, sleep: async () => {}, maxRetries: 3 });
    await expect(http.json('https://x.test/a', { signal: c.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(n).toBe(1);
  });
  it('aborting during a retry backoff stops before the next attempt', async () => {
    let n = 0; const c = new AbortController();
    const http = new Http({ fetch: async () => { n++; return new Response('', { status: 503 }); }, sleep: async () => { c.abort(); }, maxRetries: 3 });
    await expect(http.json('https://x.test/a', { signal: c.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(n).toBe(1);
  });
});

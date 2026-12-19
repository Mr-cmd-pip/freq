import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { loadConfig } from '../src/config';
import { MockProvider } from '../src/providers/mock';
import { describeError, rateLimit, redact } from '../src/security';
import { Hono } from 'hono';
import { freshDb } from './helpers';

let app: ReturnType<typeof buildApp>;
beforeEach(async () => { app = buildApp({ ...loadConfig({}), offlineDemo: true }, await freshDb(), [new MockProvider()]); });
const post = (path: string, body: unknown, headers: Record<string, string> = {}) => app.request(path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });

describe('redaction', () => {
  it('strips credentials, tokens and emails from anything logged', () => {
    const s = redact('GET https://api.jamendo.com/v3?client_id=abc123&x=1 failed; Bearer eyJhbGci.OiJ9 ; refresh_token=zzz; mail a.b@example.com; code=AQD&state=1');
    expect(s).not.toMatch(/abc123|eyJhbGci|zzz|a\.b@example|AQD/); expect(s).toContain('client_id=[redacted]'); expect(s).toContain('[email]');
  });
  it('describes an error on one line without its object', () => { expect(describeError(Object.assign(new Error('boom client_id=SECRET'), { headers: { authorization: 'x' } }))).toBe('Error: boom client_id=[redacted]'); });
});

describe('headers, CORS and limits', () => {
  it('API responses are nosniff, no-referrer; account/auth/config responses are never cacheable', async () => {
    const r = await app.request('/api/config'); expect(r.headers.get('x-content-type-options')).toBe('nosniff'); expect(r.headers.get('referrer-policy')).toBe('no-referrer'); expect(r.headers.get('cache-control')).toBe('no-store');
    expect((await app.request('/api/health')).headers.get('cache-control')).toBeNull();
  });
  it('sends no CORS headers (same-origin API) and does not answer cross-origin preflights permissively', async () => {
    const r = await app.request('/api/providers', { headers: { origin: 'https://evil.example' } }); expect(r.headers.get('access-control-allow-origin')).toBeNull();
    const p = await app.request('/api/me/likes', { method: 'OPTIONS', headers: { origin: 'https://evil.example', 'access-control-request-method': 'PUT' } }); expect(p.headers.get('access-control-allow-origin')).toBeNull();
  });
  it('oversized and undeclared-length write bodies are refused before parsing', async () => {
    expect((await post('/api/auth/demo', { name: 'x'.repeat(70_000) })).status).toBe(413);
    expect((await app.request('/api/auth/demo', { method: 'POST', headers: { 'content-length': 'abc' }, body: '{}' })).status).toBe(413);
  });
  it('deep health checks the database and leaks no configuration', async () => {
    const r = await app.request('/api/health?deep=1'); const b = await r.json() as Record<string, unknown>;
    expect(r.status).toBe(200); expect(b).toMatchObject({ ok: true, db: 'ok' }); expect(Object.keys(b).sort()).toEqual(['db', 'dbMs', 'ok']);
  });
  it('rate limiter: blocks past the quota with Retry-After, then recovers; keyed by IP', async () => {
    let t = 0; const a = new Hono(); a.use('*', rateLimit('t', 3, 60_000, () => t)); a.get('/', (c) => c.text('ok'));
    const hit = (ip: string) => a.request('/', { headers: { 'cf-connecting-ip': ip } });
    for (let i = 0; i < 3; i++) expect((await hit('1.1.1.1')).status).toBe(200);
    const blocked = await hit('1.1.1.1'); expect(blocked.status).toBe(429); expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0);
    expect((await hit('2.2.2.2')).status).toBe(200); t = 61_000; expect((await hit('1.1.1.1')).status).toBe(200);
  });
  it('auth endpoint is rate limited in the real app', async () => {
    let last = 0; for (let i = 0; i < 25; i++) last = (await post('/api/auth/demo', { name: 'a' }, { 'cf-connecting-ip': '9.9.9.9' })).status;
    expect(last).toBe(429);
  });
});

describe('anonymous monitoring endpoints', () => {
  it('client error reports: validated, redacted, stripped of query strings; one log line, no storage', async () => {
    const lines: string[] = []; const m = new Hono(); (await import('../src/security')).registerMonitoring(m as never, (l) => lines.push(l));
    const r = await m.request('/api/client-error', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ message: 'x failed at ?code=SECRETCODE token=abc', route: '/callback?code=SECRETCODE#frag', kind: 'error', build: 'b1' }) });
    expect(r.status).toBe(204); const o = JSON.parse(lines[0]!); expect(lines[0]).not.toContain('SECRETCODE'); expect(o.route).toBe('/callback');
    expect((await m.request('/api/client-error', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status).toBe(400);
  });
  it('csp reports keep only the blocked origin and directive', async () => {
    const lines: string[] = []; const m = new Hono(); (await import('../src/security')).registerMonitoring(m as never, (l) => lines.push(l));
    await m.request('/api/csp-report', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ 'csp-report': { 'blocked-uri': 'https://cdn.example/a.js?token=zzz', 'effective-directive': 'script-src', 'document-uri': 'https://freq/x?code=1' } }) });
    expect(JSON.parse(lines[0]!)).toEqual({ type: 'csp', directive: 'script-src', blocked: 'https://cdn.example', route: '/x' });
  });
});

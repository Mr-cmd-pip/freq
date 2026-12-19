import type { Context, MiddlewareHandler } from 'hono';

/** Remove anything that could be a credential or personal detail before text reaches a log. */
export function redact(s: string): string {
  return s
    .replace(/(client_id|client_secret|access_token|refresh_token|code|code_verifier|api_key|apikey|token|key)=([^&\s"']+)/gi, '$1=[redacted]')
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [redacted]')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]')
    .slice(0, 500);
}
/** One-line, redacted description of an error (never the whole object, which can carry request URLs or headers). */
export const describeError = (e: unknown) => redact(e instanceof Error ? `${e.name}: ${e.message}` : String(e));

/**
 * Per-isolate sliding-window limiter keyed by client IP. Best effort: each Worker isolate counts for itself, so this slows scripts and
 * accidents but is not a global quota. A real cap belongs in a Cloudflare rate-limiting rule (dashboard setting, not done here).
 */
export function rateLimit(name: string, max: number, windowMs = 60_000, now: () => number = Date.now): MiddlewareHandler {
  const hits = new Map<string, number[]>();
  return async (c, next) => {
    const ip = c.req.header('cf-connecting-ip') ?? 'local', t = now(), since = t - windowMs;
    const list = (hits.get(ip) ?? []).filter((x) => x > since);
    if (list.length >= max) {
      c.header('Retry-After', String(Math.max(1, Math.ceil((list[0]! + windowMs - t) / 1000))));
      return c.json({ error: 'Too many requests. Please slow down and try again shortly.' }, 429);
    }
    list.push(t); hits.set(ip, list);
    if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((x) => x > since)) hits.delete(k);   // bound memory
    c.header('X-RateLimit-Policy', `${name};w=${Math.round(windowMs / 1000)};q=${max}`);
    return next();
  };
}

/** Headers every API response gets. Account and auth responses are never cached by anyone. */
export const apiHeaders: MiddlewareHandler = async (c, next) => {
  await next();
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('Referrer-Policy', 'no-referrer');
  const p = new URL(c.req.url).pathname;
  if (/^\/api\/(me|auth|spotify|config|client-error|csp-report)/.test(p)) c.header('Cache-Control', 'no-store');
};

/** Reject oversized request bodies before any handler parses them: by Content-Length when declared, else by counting bytes as they stream (stops at the cap). */
export const maxBody = (bytes: number): MiddlewareHandler => async (c, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(c.req.method)) return next();
  const len = c.req.header('content-length');
  if (len !== undefined) { if (!/^\d+$/.test(len) || Number(len) > bytes) return c.json({ error: 'Request body is too large.' }, 413); return next(); }
  const rd = c.req.raw.clone().body?.getReader(); let n = 0;
  while (rd) { const { done, value } = await rd.read(); if (done) break; n += value.length; if (n > bytes) { void rd.cancel(); return c.json({ error: 'Request body is too large.' }, 413); } }
  return next();
};

const s = (v: unknown, n: number) => (typeof v === 'string' ? redact(v).slice(0, n) : '');
/** Route path only: never the query string or fragment, which can carry codes and tokens. */
const pathOnly = (v: unknown) => { try { return new URL(String(v), 'https://x.invalid').pathname.slice(0, 120); } catch { return ''; } };

/** Anonymous client error reports and CSP violation reports: no cookies, no IP, no user id, nothing stored; one redacted log line each. */
export function registerMonitoring(app: { post: (path: string, ...h: MiddlewareHandler[]) => unknown }, log: (line: string) => void = (l) => console.log(l)) {
  app.post('/api/client-error', rateLimit('client-error', 10), maxBody(8_000), async (c: Context) => {
    const b = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!b || typeof b.message !== 'string') return c.json({ error: 'message is required' }, 400);
    log(JSON.stringify({ type: 'client-error', message: s(b.message, 300), kind: s(b.kind, 20), route: pathOnly(b.route), build: s(b.build, 40), stackTop: s(b.stack, 300) }));
    return c.body(null, 204);
  });
  app.post('/api/csp-report', rateLimit('csp-report', 20), maxBody(8_000), async (c: Context) => {
    const raw = (await c.req.json().catch(() => null)) as { 'csp-report'?: Record<string, unknown> } | null, r = raw?.['csp-report'];
    if (!r) return c.body(null, 204);
    let blocked: string; try { blocked = new URL(String(r['blocked-uri'])).origin; } catch { blocked = s(r['blocked-uri'], 20); }   // origin only
    log(JSON.stringify({ type: 'csp', directive: s(r['effective-directive'] ?? r['violated-directive'], 40), blocked, route: pathOnly(r['document-uri']) }));
    return c.body(null, 204);
  });
}

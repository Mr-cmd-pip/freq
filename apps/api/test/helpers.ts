import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { D1Database } from '@cloudflare/workers-types';
import { drizzle } from 'drizzle-orm/d1';
import { getPlatformProxy } from 'wrangler';
import { afterAll } from 'vitest';
import type { Db } from '../src/db';
import { DDL } from '../src/schema';
import { Http, type FetchFn } from '../src/http';

export const fixture = (name: string) => JSON.parse(readFileSync(new URL(`../../../fixtures/${name}`, import.meta.url), 'utf8'));

/** Fake HTTP: first route whose key is a substring of the URL wins; unmatched URLs fail the test loudly. */
export function fakeHttp(routes: Record<string, unknown | (() => Response | Promise<Response>)>) {
  const calls: string[] = [], inits: RequestInit[] = [];
  const fetch: FetchFn = async (url, init) => {
    calls.push(url); inits.push(init ?? {});
    const key = Object.keys(routes).find((k) => url.includes(k));
    if (!key) throw new Error(`unexpected request: ${url}`);
    const v = routes[key];
    return typeof v === 'function' ? await (v as () => Response | Promise<Response>)() : new Response(JSON.stringify(v), { status: 200 });
  };
  return { http: new Http({ fetch, sleep: async () => {}, maxRetries: 1 }), calls, inits };
}

/**
 * A REAL local D1 (miniflare/workerd via wrangler's platform proxy), not better-sqlite3: same async driver, same SQL dialect limits
 * (no transactions, 100 bound params). One proxy per test file; every call returns freshly-created empty tables.
 */
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>> | undefined;
afterAll(async () => { await proxy?.dispose(); proxy = undefined; });
export async function freshDb(): Promise<Db> {
  proxy ??= await getPlatformProxy<{ DB: D1Database }>({ configPath: new URL('../../../wrangler.toml', import.meta.url).pathname, persist: { path: mkdtempSync(join(tmpdir(), 'freq-d1-')) } });
  const d1 = proxy.env.DB;
  for (const t of ['cache', 'users', 'sessions', 'likes', 'saved_albums', 'playlists', 'playlist_items', 'history']) await d1.prepare(`DROP TABLE IF EXISTS ${t}`).run();
  for (const s of DDL) await d1.prepare(s).run();
  return drizzle(d1) as unknown as Db;
}

/** Fastify-inject-shaped wrapper over Hono's app.request (keeps the older tests readable). */
export async function inject(app: { request(i: string, init?: RequestInit): Response | Promise<Response> }, req: string | { url: string; headers?: Record<string, string> }) {
  const r = await app.request(typeof req === 'string' ? req : req.url, typeof req === 'string' ? undefined : { headers: req.headers });
  const bytes = new Uint8Array(await r.arrayBuffer());
  return { statusCode: r.status, headers: Object.fromEntries(r.headers) as Record<string, string>, json: () => JSON.parse(new TextDecoder().decode(bytes)), bytes };
}

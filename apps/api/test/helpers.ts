import { readFileSync } from 'node:fs';
import { Http, type FetchFn } from '../src/http';

export const fixture = (name: string) => JSON.parse(readFileSync(new URL(`../../../fixtures/${name}`, import.meta.url), 'utf8'));

/** Fake HTTP: first route whose key is a substring of the URL wins; unmatched URLs fail the test loudly. */
export function fakeHttp(routes: Record<string, unknown | (() => Response)>) {
  const calls: string[] = [], inits: RequestInit[] = [];
  const fetch: FetchFn = async (url, init) => {
    calls.push(url); inits.push(init ?? {});
    const key = Object.keys(routes).find((k) => url.includes(k));
    if (!key) throw new Error(`unexpected request: ${url}`);
    const v = routes[key];
    return typeof v === 'function' ? (v as () => Response)() : new Response(JSON.stringify(v), { status: 200 });
  };
  return { http: new Http({ fetch, sleep: async () => {}, maxRetries: 1 }), calls, inits };
}

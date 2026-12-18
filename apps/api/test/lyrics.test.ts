import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createCache, type Cache, type Db } from '../src/db';
import { LrclibClient, MusixmatchClient } from '../src/lyrics/clients';
import { LyricsService } from '../src/lyrics/service';
import { buildApp } from '../src/app';
import { loadConfig } from '../src/config';
import { MockProvider } from '../src/providers/mock';
import { fakeHttp, fixture, freshDb, inject } from './helpers';

const q = { id: 'jamendo:1', title: 'Get Lucky', artist: 'Daft Punk', album: 'Random Access Memories', durationMs: 369_000 };
let db: Db, ns = 0;
beforeEach(async () => { db = await freshDb(); });
/** Each svc() gets its own cache namespace in the shared per-test DB (they used to each get a fresh in-memory DB). */
const isolatedCache = (): Cache => { const base = createCache(db), p = `${++ns}:`; return { wrap: ((k: string, ...r: [never, never, never?]) => (base.wrap as (...a: unknown[]) => unknown)(p + k, ...r)) as Cache['wrap'], wrapStale: ((k: string, ...r: [never, never, never]) => (base.wrapStale as (...a: unknown[]) => unknown)(p + k, ...r)) as Cache['wrapStale'] }; };
const svc = (routes: Record<string, unknown>, mm?: Record<string, unknown>) => {
  const l = fakeHttp(routes), m = mm ? fakeHttp(mm) : undefined;
  return { s: new LyricsService(isolatedCache(), new LrclibClient(l.http), m ? new MusixmatchClient('KEY', m.http) : undefined), l, m };
};
const notFound = () => new Response('{}', { status: 404 });

describe('LyricsService', () => {
  it('real LRCLIB response: line-synced, first line at 31.48s, words estimated', async () => {
    const { s } = svc({ '/api/get': fixture('lrclib.json') });
    const r = await s.get(q);
    expect(r.lyrics).toMatchObject({ type: 'line', source: 'LRCLIB', syncQuality: 'estimated' });
    expect(r.lyrics!.lines[0]).toMatchObject({ start: 31.48, estimated: true });
    expect(r.lyrics!.lines.length).toBeGreaterThan(50);
  });
  it('plain-only response -> static lyrics', async () => {
    const { s } = svc({ '/api/get': { ...fixture('lrclib.json'), syncedLyrics: null } });
    expect((await s.get(q)).lyrics).toMatchObject({ type: 'static', source: 'LRCLIB', syncQuality: 'none' });
  });
  it('synced lyrics are parsed to line type with estimated words', async () => {
    const { s } = svc({ '/api/get': { syncedLyrics: '[00:01.00]hello there\n[00:05.00]bye', plainLyrics: 'hello there\nbye' } });
    const r = await s.get(q);
    expect(r.lyrics).toMatchObject({ type: 'line', syncQuality: 'estimated', source: 'LRCLIB' });
    expect(r.lyrics!.lines[0]!.words).toHaveLength(2);
  });
  it('exact lookup 404 -> search fallback picks a synced hit within ±3s of the duration', async () => {
    const { s, l } = svc({ '/api/get': notFound, '/api/search': [
      { duration: 200, syncedLyrics: '[00:01.00]wrong length' },
      { duration: 368, plainLyrics: 'plain only' },
      { duration: 370, syncedLyrics: '[00:02.00]right one' }] });
    const r = await s.get(q);
    expect(l.calls.map((c) => new URL(c).pathname)).toEqual(['/api/get', '/api/search']);
    expect(r.lyrics!.lines[0]!.words[0]!.text).toBe('right ');
  });
  it('flags instrumentals instead of showing empty lyrics', async () => {
    const { s } = svc({ '/api/get': { instrumental: true } });
    expect(await s.get(q)).toEqual({ lyrics: null, instrumental: true });
  });
  it('Musixmatch only runs when LRCLIB has nothing, and strips the free-tier disclaimer', async () => {
    const mm = { '/matcher.lyrics.get': { message: { header: { status_code: 200 }, body: { lyrics: { lyrics_body: 'line one\nline two\n\n*******  This Lyrics is NOT for Commercial use *******' } } } } };
    const hit = svc({ '/api/get': { syncedLyrics: '[00:01.00]x' } }, mm);
    await hit.s.get(q);
    expect(hit.m!.calls).toHaveLength(0);
    const miss = svc({ '/api/get': notFound, '/api/search': [] }, mm);
    const r = await miss.s.get(q);
    expect(r.lyrics).toMatchObject({ type: 'static', source: 'Musixmatch' });
    expect(r.lyrics!.lines.map((x) => x.words[0]?.text)).toEqual(['line one', 'line two']);
  });
  it('nothing found anywhere -> null (not an error)', async () => {
    const { s } = svc({ '/api/get': notFound, '/api/search': [] });
    expect((await s.get(q)).lyrics).toBeNull();
  });
  it('caches hits and misses (second call makes no HTTP request)', async () => {
    const { s, l } = svc({ '/api/get': { plainLyrics: 'a' } });
    await s.get(q); await s.get(q);
    expect(l.calls).toHaveLength(1);
    const miss = svc({ '/api/get': notFound, '/api/search': [] });
    await miss.s.get(q); await miss.s.get(q);
    expect(miss.l.calls).toHaveLength(2); // get+search once, not twice
  });
  it('does not cache upstream failures', async () => {
    let n = 0;
    const { s } = svc({ '/api/get': () => { n++; return new Response('{}', { status: 403 }); } });
    await expect(s.get(q)).rejects.toThrow(); await expect(s.get(q)).rejects.toThrow();
    expect(n).toBe(2);
  });
});

describe('GET /api/lyrics (demo catalog)', () => {
  let app: ReturnType<typeof buildApp>;
  beforeAll(async () => { app = buildApp({ ...loadConfig({}), offlineDemo: true }, await freshDb(), [new MockProvider()]); });
  const get = (id: string) => inject(app, `/api/lyrics?id=${id}&title=T&artist=A&durationMs=70000`).then((r) => r.json());
  it.each([['mock:1', 'word'], ['mock:2', 'word'], ['mock:3', 'line'], ['mock:4', 'static']])('%s -> %s', async (id, type) => {
    const r = await get(id);
    expect(r.lyrics.type).toBe(type);
    expect(r.lyrics.source).toBe('Freq demo lyrics');
    expect(r.reportUrl).toContain(`track=${encodeURIComponent(id)}`);
  });
  it('mock:1 has a duet, backing vocals and a long instrumental break', async () => {
    const { lyrics } = await get('mock:1');
    expect(new Set(lyrics.lines.map((l: { agent: string }) => l.agent))).toEqual(new Set(['v1', 'v2']));
    expect(lyrics.lines.some((l: { isBackground: boolean }) => l.isBackground)).toBe(true);
    const main = lyrics.lines.filter((l: { isBackground: boolean }) => !l.isBackground);
    const gaps = main.slice(1).map((l: { start: number }, i: number) => l.start - main[i].end);
    expect(Math.max(...gaps)).toBeGreaterThan(8);
  });
  it('tracks without demo lyrics -> null; missing params -> 400', async () => {
    expect((await get('mock:5')).lyrics).toBeNull();
    expect((await inject(app, '/api/lyrics?id=x')).statusCode).toBe(400);
  });
});

describe('provider-restricted lyrics (Spotify policy III.5)', () => {
  it('a Spotify track gets an explicit restricted result and no lyrics source is contacted', async () => {
    const { s, l, m } = svc({ '/api/get': fixture('lrclib.json') }, { '/ws': {} });
    const r = await s.get({ ...q, id: 'spotify:abc' });
    expect(r.lyrics).toBeNull(); expect(r.restricted).toMatch(/Spotify/);
    expect(l.calls.length).toBe(0); expect(m!.calls.length).toBe(0);
  });
  it('the HTTP route answers 200 with the reason, not an error', async () => {
    const app = buildApp({ ...loadConfig({}), offlineDemo: true }, await freshDb(), [new MockProvider()]);
    const res = await inject(app, `/api/lyrics?id=${encodeURIComponent('spotify:abc')}&title=x&artist=y&durationMs=1000`);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ lyrics: null, restricted: expect.stringMatching(/Spotify/) });
  });
});

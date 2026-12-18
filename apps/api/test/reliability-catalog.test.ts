import { beforeEach, describe, expect, it } from 'vitest';
import type { CatalogProvider, ProviderId, Track } from '@freq/shared';
import { Catalog, rank } from '../src/catalog';
import { cacheTable, createCache, type Db } from '../src/db';
import { HttpError } from '../src/http';
import { AudiusProvider } from '../src/providers/audius';
import { MusicBrainz } from '../src/providers/musicbrainz';
import { buildProviders } from '../src/app';
import { loadConfig } from '../src/config';
import { ProviderGuard } from '../src/reliability';
import { fakeHttp, freshDb } from './helpers';

const trk = (id: string, provider: ProviderId, title = 'Song', kind: 'full' | 'none' | 'spotify' = 'full', over: Partial<Track> = {}): Track => ({
  id, provider, title, artists: [{ name: 'Band' }], durationMs: 200_000,
  playback: kind === 'full' ? { kind, url: 'u' } : kind === 'spotify' ? { kind, uri: 'spotify:track:1' } : { kind, reason: 'no audio here' }, attribution: { provider, label: provider }, ...over });
const prov = (id: ProviderId, fn: () => Promise<Track[]>): CatalogProvider => ({ id, attribution: { provider: id, label: id }, searchTracks: fn } as unknown as CatalogProvider);

let db: Db; let now = 1_000_000;
beforeEach(async () => { db = await freshDb(); now = 1_000_000; });
const cache = () => createCache(db, () => now);
const guard = (o = {}) => new ProviderGuard({ now: () => now, ...o });

describe('partial availability', () => {
  it('a hanging provider times out; the others still answer, and the error says why', async () => {
    const c = new Catalog([prov('mock', () => new Promise(() => {})), prov('jamendo', async () => [trk('jamendo:1', 'jamendo')])], cache(), undefined, new Set(), new ProviderGuard({ timeoutMs: 25 }));
    const r = await c.search('song');
    expect(r.items.map((t) => t.id)).toEqual(['jamendo:1']);
    expect(r.errors).toMatchObject([{ provider: 'mock', code: 'timeout' }]);
  });
  it.each([[403, 'refused'], [429, 'rate_limited'], [503, 'unavailable']])('HTTP %i from one provider -> code %s, other results intact', async (status, code) => {
    const c = new Catalog([prov('mock', async () => { throw new HttpError(status, 'x', status === 429 ? 2000 : undefined); }), prov('jamendo', async () => [trk('jamendo:1', 'jamendo')])], cache(), undefined, new Set(), guard());
    const r = await c.search('song');
    expect(r.items).toHaveLength(1); expect(r.errors).toMatchObject([{ provider: 'mock', status, code }]);
    if (status === 429) expect(r.errors[0]!.retryAfterMs).toBe(2000);
  });
  it('every provider failing yields empty items with one structured error each (no throw)', async () => {
    const c = new Catalog([prov('mock', async () => { throw new HttpError(503, 'x'); }), prov('jamendo', async () => { throw new HttpError(500, 'y'); })], cache(), undefined, new Set(), guard());
    const r = await c.search('song'); expect(r.items).toEqual([]); expect(r.errors.map((e) => e.provider).sort()).toEqual(['jamendo', 'mock']);
  });
  it('search reports provider status for the UI', async () => {
    const c = new Catalog([prov('jamendo', async () => [])], cache(), undefined, new Set(), guard());
    expect((await c.search('x')).providers).toMatchObject([{ provider: 'jamendo', state: 'ok', playback: 'full' }]);
  });
  it('restricting to one provider never calls the others', async () => {
    let called = 0;
    const c = new Catalog([prov('mock', async () => { called++; return []; }), prov('jamendo', async () => [trk('jamendo:1', 'jamendo')])], cache(), undefined, new Set(), guard());
    expect((await c.search('s', { providers: ['jamendo'] })).items).toHaveLength(1); expect(called).toBe(0);
  });
});

describe('circuit breaker through the catalog', () => {
  it('after repeated failures the provider is skipped (not called) and then recovers', async () => {
    let calls = 0, healthy = false;
    const flaky = prov('jamendo', async () => { calls++; if (!healthy) throw new HttpError(503, 'down'); return [trk('jamendo:1', 'jamendo')]; });
    const c = new Catalog([flaky], cache(), undefined, new Set(), guard({ failureThreshold: 2, openMs: 10_000 }));
    await c.search('a'); await c.search('b');
    const before = calls;
    const r = await c.search('c'); expect(calls).toBe(before); expect(r.errors[0]).toMatchObject({ code: 'circuit_open' });
    now += 10_001; healthy = true;
    expect((await c.search('d')).items).toHaveLength(1);
  });
});

describe('caching and stale recovery', () => {
  it('serves fresh cache until expiry, then refetches', async () => {
    let n = 0; const c = new Catalog([prov('jamendo', async () => { n++; return [trk('jamendo:1', 'jamendo')]; })], cache(), undefined, new Set(), guard());
    await c.search('q'); await c.search('q'); expect(n).toBe(1);
    now += 31 * 60_000; await c.search('q'); expect(n).toBe(2);
  });
  it('when the provider fails after expiry, saved results (within the 30 min stale window) are served and flagged stale', async () => {
    let fail = false; const c = new Catalog([prov('jamendo', async () => { if (fail) throw new HttpError(503, 'down'); return [trk('jamendo:1', 'jamendo')]; })], cache(), undefined, new Set(), guard());
    await c.search('q'); now += 59 * 60_000; fail = true;   // 29 min past expiry
    const r = await c.search('q'); expect(r.items).toHaveLength(1); expect(r.errors).toMatchObject([{ provider: 'jamendo', stale: true }]);
  });
  it('...but not once the saved copy is more than 30 min past expiry (61 min after it was fetched)', async () => {
    let fail = false; const c = new Catalog([prov('jamendo', async () => { if (fail) throw new HttpError(503, 'down'); return [trk('jamendo:1', 'jamendo')]; })], cache(), undefined, new Set(), guard());
    await c.search('q'); now += 61 * 60_000; fail = true;
    const r = await c.search('q'); expect(r.items).toEqual([]); expect(r.errors[0]).toMatchObject({ provider: 'jamendo', stale: false });
  });
  it('Audius results are never written to the cache (its terms allow session-only caching)', async () => {
    let n = 0; const c = new Catalog([prov('audius', async () => { n++; return [trk('audius:1', 'audius')]; })], cache(), undefined, new Set(), guard());
    await c.search('q'); await c.search('q'); expect(n).toBe(2);
    expect((await db.select().from(cacheTable)).filter((r) => r.key.includes('audius'))).toEqual([]);
  });
});

describe('feature flags and credentials', () => {
  it('Audius is off by default and when the flag is anything but "true"', () => {
    expect(buildProviders(loadConfig({ JAMENDO_CLIENT_ID: 'x' })).map((p) => p.id)).toEqual(['jamendo']);
    expect(buildProviders(loadConfig({ JAMENDO_CLIENT_ID: 'x', AUDIUS_ENABLED: '1' })).map((p) => p.id)).toEqual(['jamendo']);
    expect(buildProviders(loadConfig({ JAMENDO_CLIENT_ID: 'x', AUDIUS_ENABLED: 'true' })).map((p) => p.id)).toEqual(['jamendo', 'audius']);
  });
  it('without a Jamendo key there is simply no Jamendo provider (no crash, no empty-key requests)', () => {
    expect(buildProviders(loadConfig({}))).toEqual([]);
    expect(buildProviders(loadConfig({ AUDIUS_ENABLED: 'true' })).map((p) => p.id)).toEqual(['audius']);
  });
  it('Deezer / iTunes flags do not exist: setting them changes nothing', () => {
    expect(buildProviders(loadConfig({ JAMENDO_CLIENT_ID: 'x', DEEZER_ENABLED: 'true', ITUNES_ENABLED: 'true' })).map((p) => p.id)).toEqual(['jamendo']);
  });
});

describe('Audius provider (mocked HTTP; shapes captured from a live read-only call)', () => {
  const row = { id: 'YmJWK', title: 'Lofi Mix', duration: 45, user: { id: 'U1', name: 'omgkirby' }, artwork: { '480x480': 'https://a/480.jpg', '150x150': 'https://a/150.jpg' }, permalink: '/omgkirbyDAO/lofi-mix', license: 'All rights reserved', is_streamable: true, is_stream_gated: false, access: { stream: true }, isrc: null, release_date: '2022-06-06T12:00:00Z' };
  it('maps a public track to full playback via the stream endpoint (never a stored URL), with attribution', async () => {
    const { http, calls } = fakeHttp({ '/tracks/search': { data: [row] } });
    const [t] = await new AudiusProvider(http).searchTracks('lofi');
    expect(calls[0]).toContain('query=lofi');
    expect(t).toMatchObject({ id: 'audius:YmJWK', durationMs: 45_000, releaseDate: '2022-06-06', artworkUrl: 'https://a/480.jpg', playback: { kind: 'full', url: 'https://api.audius.co/v1/tracks/YmJWK/stream?app_name=Freq' }, attribution: { provider: 'audius', url: 'https://audius.co/omgkirbyDAO/lofi-mix', license: 'All rights reserved' } });
  });
  it.each([['stream-gated', { is_stream_gated: true }], ['no stream access', { access: { stream: false } }], ['not streamable', { is_streamable: false }], ['deleted', { is_delete: true }], ['unavailable', { is_available: false }]])('%s tracks are not playable', async (_n, over) => {
    const { http } = fakeHttp({ '/tracks/search': { data: [{ ...row, ...over }] } });
    expect((await new AudiusProvider(http).searchTracks('x'))[0]!.playback).toMatchObject({ kind: 'none' });
  });
  it('unlisted / malformed rows are dropped, 404 on getTrack is null', async () => {
    const { http } = fakeHttp({ '/tracks/search': { data: [{ ...row, is_unlisted: true }, { id: 'x' }, null] }, '/tracks/MISSING': () => new Response('{}', { status: 404 }) });
    const p = new AudiusProvider(http); expect(await p.searchTracks('x')).toEqual([]); expect(await p.getTrack('MISSING')).toBeNull();
  });
});

describe('enrichment never overrides provider data', () => {
  const REL = '76df3287-6cda-33eb-8e9a-044b5e15ffdd', REC = '0e1b7e5a-0d0b-4f6e-9d3c-7c5f6a0f6a11';
  const mb = (cover: () => Response) => new MusicBrainz('c', fakeHttp({ '/ws/2/isrc/': { recordings: [{ id: REC, releases: [{ id: REL, date: '2013' }] }] } }).http, async () => cover());
  const withTrack = (t: Track, m: MusicBrainz) => new Catalog([{ ...prov('jamendo', async () => []), getTrack: async () => t } as CatalogProvider], cache(), m, new Set(), guard());
  it('adds missing artwork from the Cover Art Archive and keeps provenance', async () => {
    const t = await withTrack(trk('jamendo:1', 'jamendo', 'S', 'full', { isrc: 'USQX91300809' }), mb(() => new Response(null, { status: 307 }))).track('jamendo:1');
    expect(t).toMatchObject({ mbid: REC, releaseDate: '2013', artworkUrl: `https://coverartarchive.org/release/${REL}/front-500`, artworkSource: 'Cover Art Archive' });
  });
  it('keeps the provider artwork when it has one', async () => {
    const t = await withTrack(trk('jamendo:1', 'jamendo', 'S', 'full', { isrc: 'USQX91300809', artworkUrl: 'https://own/a.jpg' }), mb(() => new Response(null, { status: 307 }))).track('jamendo:1');
    expect(t.artworkUrl).toBe('https://own/a.jpg'); expect(t.artworkSource).toBeUndefined();
  });
  it('missing artwork is cached as missing; an outage is NOT cached', async () => {
    let calls = 0, status = 404;
    const m = mb(() => { calls++; return new Response(null, { status }); });
    const c = withTrack(trk('jamendo:1', 'jamendo', 'S', 'full', { isrc: 'USQX91300809' }), m);
    expect((await c.track('jamendo:1', true)).artworkUrl).toBeUndefined();
    await c.track('jamendo:1', true); expect(calls).toBe(1);                       // negative cache hit
    status = 500; calls = 0; now += 8 * 24 * 3_600_000;                            // expire it; now CAA is down
    await c.track('jamendo:1', true); await c.track('jamendo:1', true); expect(calls).toBe(2);  // retried, not remembered
  });
  it('never alters Spotify items', async () => {
    const t = await withTrack(trk('spotify:1', 'spotify', 'S', 'spotify', { isrc: 'USQX91300809' }), mb(() => new Response(null, { status: 307 }))).track('spotify:1').catch(() => null);
    expect(t?.artworkUrl).toBeUndefined();
  });
  it('enrichment failure (MusicBrainz 503) leaves the track untouched and does not throw', async () => {
    const m = new MusicBrainz('c', fakeHttp({ '/ws/2/isrc/': () => new Response('busy', { status: 503 }) }).http, async () => new Response(null, { status: 307 }));
    const orig = trk('jamendo:1', 'jamendo', 'S', 'full', { isrc: 'USQX91300809' });
    const r = await withTrack(orig, m).track('jamendo:1');
    expect(r.id).toBe('jamendo:1'); expect(r.artworkUrl).toBeUndefined(); expect(r.mbid).toBeUndefined();
  });
});

describe('relevance ranking and playback capability', () => {
  const list = [trk('a', 'mock', 'Get Lucky (Live)'), trk('b', 'mock', 'Lucky Star'), trk('c', 'jamendo', 'Get Lucky', 'none'), trk('d', 'jamendo', 'Get Lucky', 'full', { artists: [{ name: 'Cover Band' }], durationMs: 100_000 }), trk('e', 'mock', 'Something Else')];
  it('exact title first, then prefix; live/remix variants after originals; unrelated last', () => {
    const ids = rank(list, 'get lucky').map((t) => t.id);
    expect(ids.indexOf('d')).toBeLessThan(ids.indexOf('a')); expect(ids.indexOf('c')).toBeLessThan(ids.indexOf('a')); expect(ids[ids.length - 1]).toBe('e');
  });
  it('a query that asks for "live" does not demote the live version', () => {
    const ids = rank(list, 'get lucky live').map((t) => t.id); expect(ids[0]).toBe('a');
  });
  it('artist in the query boosts that artist', () => {
    const ids = rank([trk('x', 'mock', 'Song', 'full', { artists: [{ name: 'Other' }] }), trk('y', 'mock', 'Song', 'full', { artists: [{ name: 'Daft Punk' }] })], 'song daft punk').map((t) => t.id); expect(ids[0]).toBe('y');
  });
  it('on equal relevance a playable copy beats a metadata-only one, and the order is stable otherwise', () => {
    const ids = rank([trk('m', 'mock', 'Same', 'none'), trk('p', 'jamendo', 'Same', 'full', { artists: [{ name: 'Other' }] })], 'same').map((t) => t.id); expect(ids).toEqual(['p', 'm']);
  });
  it('playableOnly filtering removes metadata-only results and keeps Spotify Premium ones', async () => {
    const c = new Catalog([prov('jamendo', async () => [trk('j:1', 'jamendo', 'A', 'none'), trk('j:2', 'jamendo', 'B', 'full', { isrc: 'X1' }), trk('s:1', 'spotify', 'C', 'spotify')])], cache(), undefined, new Set(), guard());
    expect((await c.search('q', { playableOnly: true })).items.map((t) => t.id).sort()).toEqual(['j:2', 's:1']);
  });
});

describe('cache policy (config-driven, per provider)', () => {
  it('the table: Jamendo 30/30 min; Spotify and Audius are never stored', async () => {
    const { providerPolicy } = await import('@freq/shared');
    expect(providerPolicy('jamendo').cache).toEqual({ ttlMs: 30 * 60_000, staleMs: 30 * 60_000 });
    expect(providerPolicy('spotify').cache).toBeNull(); expect(providerPolicy('audius').cache).toBeNull();
  });
  it('config can shorten Jamendo\'s TTL and stale window; it cannot make a never-cached provider cacheable', async () => {
    let n = 0, m = 0;
    const c = new Catalog([prov('jamendo', async () => { n++; return []; }), prov('spotify', async () => { m++; return []; })], cache(), undefined, new Set(), guard(), { jamendo: { ttlMin: 5 }, spotify: { ttlMin: 999, staleMin: 999 } });
    await c.search('q'); now += 6 * 60_000; await c.search('q'); expect(n).toBe(2);       // 5 min TTL honoured
    await c.search('q'); await c.search('q'); expect(m).toBe(4);                            // spotify: every call goes upstream
  });
  it('loadConfig reads CACHE_* in minutes and ignores junk', async () => {
    const { loadConfig } = await import('../src/config');
    expect(loadConfig({ CACHE_TTL_MIN_JAMENDO: '10', CACHE_STALE_MIN_JAMENDO: '15' }).cache.jamendo).toEqual({ ttlMin: 10, staleMin: 15 });
    expect(loadConfig({ CACHE_TTL_MIN_JAMENDO: 'abc', CACHE_STALE_MIN_JAMENDO: '-3' }).cache.jamendo).toEqual({ ttlMin: undefined, staleMin: undefined });
  });
  it('wrangler.toml never enables Audius', async () => {
    const { readFileSync } = await import('node:fs');
    expect(readFileSync(new URL('../../../wrangler.toml', import.meta.url), 'utf8')).not.toMatch(/AUDIUS_ENABLED/);
  });
});

describe('Spotify separation', () => {
  it('the same recording from Spotify and another provider stays two results: no merge, no cross-class alternate, Spotify listed last', async () => {
    const mk = (p: ProviderId) => ({ id: `${p}:1`, provider: p, title: 'Same Song', artists: [{ name: 'Same Band' }], durationMs: 200_000, isrc: 'USAAA1111111', playback: { kind: p === 'spotify' ? 'spotify' : 'full', url: 'u', uri: 'u' }, attribution: { provider: p, label: p } }) as unknown as Track;
    const c = new Catalog([prov('spotify', async () => [mk('spotify')]), prov('jamendo', async () => [mk('jamendo')])], cache(), undefined, new Set(), guard());
    const r = await c.search('same song');
    expect(r.items.map((t) => t.provider)).toEqual(['jamendo', 'spotify']);
    expect(r.items.every((t) => !t.alternates?.length)).toBe(true);
  });
});

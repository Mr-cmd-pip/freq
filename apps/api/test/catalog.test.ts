import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { CatalogProvider, Track } from '@freq/shared';
import { buildApp } from '../src/app';
import { Catalog } from '../src/catalog';
import { createCache, type Db } from '../src/db';
import { HttpError } from '../src/http';
import { MockProvider } from '../src/providers/mock';
import { loadConfig } from '../src/config';
import { freshDb, inject } from './helpers';

const t = (id: string, provider: Track['provider'], kind: 'full' | 'none', isrc = 'ISRC1'): Track => ({
  id, provider, title: 'Same Song', artists: [{ name: 'Band' }], durationMs: 200_000, isrc,
  playback: kind === 'full' ? { kind, url: 'f' } : { kind, reason: 'p' }, attribution: { provider, label: provider } });
const fake = (id: 'mock' | 'jamendo', fn: () => Promise<Track[]>): CatalogProvider =>
  ({ id, attribution: { provider: id, label: id }, searchTracks: fn } as unknown as CatalogProvider);

describe('Catalog', () => {
  let db: Db;
  beforeEach(async () => { db = await freshDb(); });
  const cache = () => createCache(db);
  it('dedupes across providers and prefers the full-length copy', async () => {
    const c = new Catalog([fake('mock', async () => [t('mock:1', 'mock', 'none')]), fake('jamendo', async () => [t('jamendo:2', 'jamendo', 'full')])], cache());
    const { items } = await c.search('same');
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ id: 'jamendo:2', alternates: [{ id: 'mock:1' }] });
  });
  it('a failing provider is reported, not swallowed, and does not hide the others', async () => {
    const c = new Catalog([fake('mock', async () => { throw new HttpError(429, 'x'); }), fake('jamendo', async () => [t('jamendo:2', 'jamendo', 'full')])], cache());
    const r = await c.search('same');
    expect(r.items).toHaveLength(1);
    expect(r.errors).toEqual([{ provider: 'mock', status: 429, code: 'rate_limited', stale: false, message: expect.stringMatching(/rate-limiting/) }]);
  });
  it('caches successful searches (second call does not hit the provider)', async () => {
    let n = 0;
    const c = new Catalog([fake('mock', async () => { n++; return []; })], cache());
    await c.search('q'); await c.search('Q');
    expect(n).toBe(1);
  });
  it('does not cache failures', async () => {
    let n = 0;
    const c = new Catalog([fake('mock', async () => { n++; throw new Error('boom'); })], cache());
    await c.search('q'); await c.search('q');
    expect(n).toBe(2);
  });
});

describe('API (offline demo catalog)', () => {
  let app: ReturnType<typeof buildApp>;
  beforeAll(async () => { app = buildApp({ ...loadConfig({}), offlineDemo: true }, await freshDb(), [new MockProvider()]); });
  it('search -> playable full track', async () => {
    const r = await inject(app, '/api/search?q=glass');
    expect(r.statusCode).toBe(200);
    expect(r.json().items[0]).toMatchObject({ id: 'mock:1', playback: { kind: 'full' } });
  });
  it('400 without q, 404 unknown track/provider', async () => {
    expect((await inject(app, '/api/search')).statusCode).toBe(400);
    expect((await inject(app, '/api/tracks/mock:999')).statusCode).toBe(404);
    expect((await inject(app, '/api/tracks/nope:1')).statusCode).toBe(404);
  });
  it('album + artist + playlist + home', async () => {
    expect((await inject(app, '/api/albums/mock:album:1')).json().tracks).toHaveLength(3);
    expect((await inject(app, '/api/artists/mock:artist:1')).json().name).toBe('Paper Lanterns');
    expect((await inject(app, '/api/playlists/mock:demo')).json().tracks).toHaveLength(6);
    expect((await inject(app, '/api/home')).json().shelves[0].albums).toHaveLength(2);
  });
  it('search by kind (albums, artists) and a home feed with a chart and featured artists', async () => {
    const albums = (await inject(app, '/api/search?q=orchard&type=album')).json();
    expect(albums.items.map((a: { title: string }) => a.title)).toEqual(['Neon Orchard']);
    const artists = (await inject(app, '/api/search?q=lantern&type=artist')).json();
    expect(artists.items).toMatchObject([{ id: 'mock:artist:1', name: 'Paper Lanterns', provider: 'mock' }]);
    expect((await inject(app, '/api/search?q=zzz&type=artist')).json()).toMatchObject({ items: [], errors: [] });
    const home = (await inject(app, '/api/home')).json();
    expect(home.popular.tracks).toHaveLength(5);
    expect(home.artists.artists.length).toBeGreaterThan(1);
  });
  it('a provider without album/artist search is skipped, and a failing extra shelf never hides the albums', async () => {
    const bare = { id: 'jamendo', attribution: { provider: 'jamendo', label: 'x' }, searchTracks: async () => [], getTrack: async () => null, getAlbum: async () => null, getArtist: async () => null, getPlaylist: async () => null,
      getNewReleases: async () => ({ title: 'New', albums: [] }), getPopularTracks: async () => { throw new HttpError(500, 'boom'); } } as unknown as CatalogProvider;
    const c = new Catalog([bare], createCache(await freshDb()));
    expect(await c.searchKind('x', 'album')).toMatchObject({ items: [], errors: [] });
    const h = await c.home();
    expect(h.shelves).toHaveLength(1); expect(h.popular).toBeUndefined(); expect(h.errors).toEqual([]);
  });
  it('demo audio supports HTTP Range (needed for seeking)', async () => {
    const r = await inject(app, { url: '/api/mock/audio/1.wav', headers: { range: 'bytes=0-99' } });
    expect(r.statusCode).toBe(206);
    expect(r.headers['content-range']).toMatch(/^bytes 0-99\/\d+$/);
    expect(r.bytes.length).toBe(100);
  });
});

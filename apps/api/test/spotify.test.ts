import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { loadConfig } from '../src/config';
import { Http } from '../src/http';
import { MockProvider } from '../src/providers/mock';
import { resetQuota, SpotifyProvider } from '../src/providers/spotify';
import { eq } from 'drizzle-orm';
import { encrypt } from '../src/auth';
import { users } from '../src/schema';
import { fakeHttp, freshDb } from './helpers';

/* eslint-disable @typescript-eslint/no-explicit-any */
const sTrack = (o: any = {}) => ({ id: 'T1', name: 'Song', uri: 'spotify:track:T1', type: 'track', duration_ms: 215_000, explicit: false, external_ids: { isrc: 'USX1' },
  external_urls: { spotify: 'https://open.spotify.com/track/T1' }, artists: [{ id: 'A1', name: 'Band' }], album: { id: 'AL1', name: 'LP', images: [{ url: 'https://i.scdn.co/a.jpg' }] }, ...o });

describe('SpotifyProvider', () => {
  const mk = (routes: Record<string, unknown>) => { const f = fakeHttp(routes); return { sp: new SpotifyProvider(async () => 'TOK', f.http), ...f }; };

  it('maps tracks: ms durations, spotify playback uri, ISRC when present, artwork, link-back; never uses preview_url', async () => {
    const { sp, calls, inits } = mk({ '/v1/search': { tracks: { items: [sTrack({ preview_url: 'https://should-not-be-used' })] } } });
    const [t] = await sp.searchTracks('band', 50);
    expect(t).toMatchObject({ id: 'spotify:T1', durationMs: 215_000, isrc: 'USX1', artworkUrl: 'https://i.scdn.co/a.jpg', playback: { kind: 'spotify', uri: 'spotify:track:T1' } });
    expect(t!.attribution.url).toBe('https://open.spotify.com/track/T1');
    expect(JSON.stringify(t)).not.toContain('should-not-be-used');
    expect(calls[0]).toContain('limit=10');                                    // API max for search, even if a caller asks for 50
    expect((inits[0]!.headers as Record<string, string>).Authorization).toBe('Bearer TOK');
  });
  it('marks restricted / unplayable tracks as not playable with a reason, and tolerates missing ISRC', async () => {
    const { sp } = mk({ '/v1/search': { tracks: { items: [sTrack({ is_playable: false, external_ids: undefined }), sTrack({ id: 'T2', restrictions: { reason: 'product' } })] } } });
    const [a, b] = await sp.searchTracks('x');
    expect(a!.playback).toMatchObject({ kind: 'none', reason: expect.stringMatching(/market/i) }); expect(a!.isrc).toBeUndefined();
    expect(b!.playback).toMatchObject({ kind: 'none', reason: expect.stringMatching(/subscription/i) });
  });
  it('album: attaches album art/ref to simplified tracks', async () => {
    const { sp } = mk({ '/v1/albums/AL1': { id: 'AL1', name: 'LP', images: [{ url: 'art' }], artists: [{ id: 'A1', name: 'Band' }], release_date: '2020-01-01', tracks: { items: [sTrack({ album: undefined })] } } });
    const al = await sp.getAlbum('album:AL1');
    expect(al.tracks[0]).toMatchObject({ artworkUrl: 'art', album: { id: 'spotify:album:AL1', title: 'LP' } });
  });
  it('playlist: reads `item` (new) and `track` (deprecated), skipping episodes, local files and nulls', async () => {
    const { sp, calls } = mk({ '/items': { items: [{ item: sTrack() }, { track: sTrack({ id: 'T3', name: 'Old field' }) }, { item: { type: 'episode', id: 'E' } }, { item: sTrack({ id: 'L', is_local: true }) }, { item: null }] }, '/v1/playlists/P1': { id: 'P1', name: 'Mix', images: [] } });
    const pl = await sp.getPlaylist('playlist:P1');
    expect(pl.tracks.map((t) => t.title)).toEqual(['Song', 'Old field']);
    expect(calls.some((c) => c.includes('/playlists/P1/items'))).toBe(true);
  });
  it('editorial playlist 404 gets an explanatory message', async () => {
    const { sp } = mk({ '/v1/playlists/': () => new Response('{}', { status: 404 }) });
    await expect(sp.getPlaylist('playlist:37i9dQZF1DXcBWIGoYBM5M')).rejects.toMatchObject({ status: 404, message: expect.stringMatching(/editorial/i) });
  });
  it('403 (Development Mode) is surfaced with an explanation, 429 keeps Retry-After', async () => {
    await expect(mk({ '/v1/search': () => new Response('{}', { status: 403 }) }).sp.searchTracks('x')).rejects.toMatchObject({ status: 403, message: expect.stringMatching(/allowlist/) });
    const slow = new SpotifyProvider(async () => 't', new Http({ fetch: async () => new Response('{}', { status: 429, headers: { 'retry-after': '90' } }), sleep: async () => {} }));
    await expect(slow.searchTracks('x')).rejects.toMatchObject({ status: 429, retryAfterMs: 90_000 });
  });
  it('artist: no top-tracks endpoint, so popular = artist search; albums limited to 10', async () => {
    const { sp, calls } = mk({ '/v1/artists/A1/albums': { items: [{ id: 'AL1', name: 'LP', artists: [] }] }, '/v1/search': { tracks: { items: [sTrack()] } }, '/v1/artists/A1': { id: 'A1', name: 'Band', images: [{ url: 'p' }] } });
    const a = await sp.getArtist('artist:A1');
    expect(a).toMatchObject({ name: 'Band', imageUrl: 'p' }); expect(a.topTracks).toHaveLength(1);
    expect(calls.join(' ')).not.toMatch(/top-tracks|recommendations|audio-features/);
    expect(calls.find((c) => c.includes('/albums'))).toContain('limit=10');
  });
});

// ── server routes ──
const cfg = { ...loadConfig({}), offlineDemo: true, spotifyClientId: 'CID', spotifyRedirectUri: 'http://127.0.0.1:5173/spotify/callback', sessionSecret: 'test-secret' };
const VERIFIER = 'v'.repeat(64);
const setup = async (routes: Record<string, unknown>, over: Partial<typeof cfg> = {}) => {
  const f = fakeHttp({ ...routes });
  const db = await freshDb();
  const app = buildApp({ ...cfg, ...over }, db, [new MockProvider()], { spotifyHttp: f.http });
  const call = async (method: string, url: string, token?: string, body?: unknown) => {
    const r = await app.request(url, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
    return { status: r.status, body: (await r.json().catch(() => ({}))) as any, headers: Object.fromEntries(r.headers) as Record<string, string> };
  };
  const link = (token?: string) => call('POST', '/api/auth/spotify', token, { code: 'CODE', codeVerifier: VERIFIER, redirectUri: cfg.spotifyRedirectUri });
  return { app, db, call, link, ...f };
};
const tokenOk = { access_token: 'ACCESS', refresh_token: 'REFRESH', expires_in: 3600 };
const ME = { id: 'sp_user', display_name: 'Spot Fan' };

describe('Spotify guidance compliance', () => {
  it('QUOTA_EXCEEDED 429: no retries, then calls stop entirely for a while (no request is even sent)', async () => {
    resetQuota(); let n = 0;
    const http = new Http({ fetch: async () => { n++; return new Response(JSON.stringify({ reason: 'QUOTA_EXCEEDED' }), { status: 429, headers: { 'retry-after': '1' } }); }, sleep: async () => {} });
    const sp = new SpotifyProvider(async () => 't', http);
    await expect(sp.searchTracks('x')).rejects.toMatchObject({ status: 429, message: expect.stringMatching(/quota/i) });
    expect(n).toBe(1);                                                  // not retried
    await expect(sp.searchTracks('y')).rejects.toMatchObject({ status: 429 });
    expect(n).toBe(1);                                                  // breaker open: no new upstream call
    resetQuota();
  });
  it('an ordinary 429 (no quota reason) still honours Retry-After and retries', async () => {
    resetQuota(); let n = 0;
    const http = new Http({ fetch: async () => (n++ < 1 ? new Response('{}', { status: 429, headers: { 'retry-after': '1' } }) : new Response(JSON.stringify({ tracks: { items: [] } }))), sleep: async () => {} });
    await expect(new SpotifyProvider(async () => 't', http).searchTracks('x')).resolves.toEqual([]);
    expect(n).toBe(2);
  });
  it('403 lists every likely cause: allowlist, owner Premium, missing scope, playback Premium', async () => {
    const f = fakeHttp({ '/v1/search': () => new Response('{}', { status: 403 }) });
    const e = await new SpotifyProvider(async () => 't', f.http).searchTracks('x').then(() => '', (x: Error) => x.message);
    for (const w of [/allowlist/, /owner/, /permission/, /Premium/]) expect(e).toMatch(w);
  });
  it('401 from the Web API says to reconnect', async () => {
    const f = fakeHttp({ '/v1/search': () => new Response('{}', { status: 401 }) });
    await expect(new SpotifyProvider(async () => 't', f.http).searchTracks('x')).rejects.toMatchObject({ status: 401, message: expect.stringMatching(/Reconnect/) });
  });
  it('redirect URIs: https or loopback IP only; never localhost or wildcards', async () => {
    const { validRedirect } = await import('../src/spotifyAuth');
    for (const ok of ['https://freq.example.com/spotify/callback', 'http://127.0.0.1:5173/spotify/callback', 'http://[::1]:8080/cb']) expect(validRedirect(ok), ok).toBe(true);
    for (const bad of ['http://localhost:5173/spotify/callback', 'http://example.com/cb', 'https://*.example.com/cb', 'nonsense']) expect(validRedirect(bad), bad).toBe(false);
    const off = buildApp({ ...cfg, spotifyRedirectUri: 'http://localhost:5173/spotify/callback' }, await freshDb(), [new MockProvider()]);
    expect((await (await off.request('/api/config')).json()).spotify).toBeNull();   // misconfigured -> Spotify stays off
  });
  it('after a revoked refresh token the user is no longer reported as linked (UI offers Connect again)', async () => {
    let n = 0;
    const { call, link } = await setup({ 'accounts.spotify.com/api/token': () => (n++ === 0 ? new Response(JSON.stringify(tokenOk)) : new Response('{"error":"invalid_grant"}', { status: 400 })), 'api.spotify.com/v1/me': ME });
    const { body } = await link();
    expect((await call('GET', '/api/me', body.token)).body.user.spotifyLinked).toBe(true);
    await call('GET', '/api/spotify/token', body.token);
    expect((await call('GET', '/api/me', body.token)).body.user.spotifyLinked).toBe(false);
  });
});

describe('Spotify auth + routes', () => {
  it('/api/config exposes only the public client id & redirect uri', async () => {
    const { call } = await setup({});
    expect((await call('GET', '/api/config')).body).toEqual({ spotify: { clientId: 'CID', redirectUri: cfg.spotifyRedirectUri, content: true }, demo: true });
    for (const off of [{ ...cfg, spotifyClientId: undefined }, { ...cfg, sessionSecret: undefined }]) // no client id, or no secret to encrypt tokens with: Spotify stays off
      expect((await (await buildApp(off, await freshDb(), [new MockProvider()]).request('/api/config')).json())).toEqual({ spotify: null, demo: true });
  });
  it('PKCE login: sends code_verifier + client_id (no secret), creates an account, issues a Freq session; refresh token stored encrypted', async () => {
    const { call, link, inits } = await setup({ 'accounts.spotify.com/api/token': tokenOk, 'api.spotify.com/v1/me': ME });
    const r = await link();
    expect(r.status).toBe(200);
    expect(r.body.user).toMatchObject({ displayName: 'Spot Fan', spotifyLinked: true });
    const body = new URLSearchParams(inits[0]!.body as string);
    expect(Object.fromEntries(body)).toEqual({ grant_type: 'authorization_code', code: 'CODE', redirect_uri: cfg.spotifyRedirectUri, client_id: 'CID', code_verifier: VERIFIER });
    expect(JSON.stringify(r.body)).not.toMatch(/REFRESH|ACCESS/);                         // never returned to the browser
    expect((await call('GET', '/api/me', r.body.token)).body.user.spotifyLinked).toBe(true);
    expect((await link()).body.user.id).toBe(r.body.user.id);                               // same Spotify account -> same user
  });
  it('rejects bad input, wrong redirect uri, and surfaces an expired code clearly', async () => {
    const { call, link } = await setup({ 'accounts.spotify.com/api/token': () => new Response('{"error":"invalid_grant"}', { status: 400 }) });
    expect((await call('POST', '/api/auth/spotify', undefined, { code: 'c', codeVerifier: 'short', redirectUri: cfg.spotifyRedirectUri })).status).toBe(400);
    expect((await call('POST', '/api/auth/spotify', undefined, { code: 'c', codeVerifier: VERIFIER, redirectUri: 'https://evil.example/cb' })).status).toBe(400);
    const r = await link(); expect(r.status).toBe(400); expect(r.body.error).toMatch(/expired|already used/);
  });
  it('signed-in users can link Spotify; a Spotify account can’t be linked to two Freq accounts', async () => {
    const { call, link } = await setup({ 'accounts.spotify.com/api/token': tokenOk, 'api.spotify.com/v1/me': ME });
    const a = (await call('POST', '/api/auth/demo', undefined, { name: 'A' })).body, b = (await call('POST', '/api/auth/demo', undefined, { name: 'B' })).body;
    const linked = await link(a.token);
    expect(linked.body.user).toMatchObject({ id: a.user.id, displayName: 'A', spotifyLinked: true }); expect(linked.body.token).toBe(a.token);
    expect((await link(b.token)).status).toBe(409);
  });
  it('/spotify/token refreshes with the stored token, caches until near expiry, and rotates refresh tokens', async () => {
    const { call, link, calls, inits } = await setup({ 'accounts.spotify.com/api/token': (() => { let n = 0; return () => new Response(JSON.stringify(n++ === 0 ? tokenOk : { access_token: 'ACCESS2', refresh_token: 'ROTATED', expires_in: 3600 })); })(), 'api.spotify.com/v1/me': ME });
    const { body } = await link();
    const t1 = await call('GET', '/api/spotify/token', body.token);
    expect(t1.body).toEqual({ accessToken: 'ACCESS2' }); expect(t1.headers['cache-control']).toBe('no-store');
    expect(Object.fromEntries(new URLSearchParams(inits[2]!.body as string))).toEqual({ grant_type: 'refresh_token', refresh_token: 'REFRESH', client_id: 'CID' });
    await call('GET', '/api/spotify/token', body.token);
    expect(calls.filter((c) => c.includes('/api/token'))).toHaveLength(2);                   // exchange + one refresh; second call served from cache
  });
  it('lost rotation race: if another isolate rotated the refresh token meanwhile, retry with the stored one instead of disconnecting', async () => {
    let n = 0; const holder: { db?: Awaited<ReturnType<typeof freshDb>> } = {};
    const { call, link, db, inits } = await setup({ 'accounts.spotify.com/api/token': async () => {
      if (n++ === 0) return new Response(JSON.stringify(tokenOk));                 // login exchange
      if (n === 2) { // refresh with the OLD token: meanwhile another isolate rotated it (write lands mid-request), so Spotify rejects ours
        await holder.db!.update(users).set({ spotifyRefreshEnc: await encrypt('test-secret', 'ROTATED') }).where(eq(users.spotifyId, 'sp_user')).run();
        return new Response('{"error":"invalid_grant"}', { status: 400 });
      }
      return new Response(JSON.stringify({ access_token: 'ACCESS3', expires_in: 3600 }));  // retry with the new token
    }, 'api.spotify.com/v1/me': ME });
    holder.db = db;
    const { body } = await link();
    const r = await call('GET', '/api/spotify/token', body.token);
    expect(r.status).toBe(200); expect(r.body).toEqual({ accessToken: 'ACCESS3' });
    expect(new URLSearchParams(inits[inits.length - 1]!.body as string).get('refresh_token')).toBe('ROTATED');
    expect((await call('GET', '/api/spotify/token', body.token)).status).toBe(200);       // still connected
  });
  it('a revoked refresh token disconnects cleanly with a reconnect message', async () => {
    let n = 0;
    const { call, link } = await setup({ 'accounts.spotify.com/api/token': () => (n++ === 0 ? new Response(JSON.stringify(tokenOk)) : new Response('{"error":"invalid_grant"}', { status: 400 })), 'api.spotify.com/v1/me': ME });
    const { body } = await link();
    const r = await call('GET', '/api/spotify/token', body.token);
    expect(r.status).toBe(401); expect(r.body.error).toMatch(/reconnect/i);
    expect((await call('GET', '/api/spotify/token', body.token)).status).toBe(401);          // refresh token was cleared
  });
  it('token / library / play need a session and a linked Spotify', async () => {
    const { call } = await setup({});
    for (const [m, u] of [['GET', '/api/spotify/token'], ['GET', '/api/spotify/library'], ['POST', '/api/spotify/play']] as const) expect((await call(m, u)).status).toBe(401);
    const { body } = await call('POST', '/api/auth/demo', undefined, { name: 'A' });
    expect((await call('GET', '/api/spotify/token', body.token)).status).toBe(409);
  });
  it('library: returns what worked and reports what failed (403 in Development Mode) instead of hiding it', async () => {
    const { call, link } = await setup({ 'accounts.spotify.com/api/token': tokenOk, 'api.spotify.com/v1/me/tracks': { items: [{ track: sTrack() }] }, 'api.spotify.com/v1/me/albums': () => new Response('{}', { status: 403 }),
      'api.spotify.com/v1/me/playlists': { items: [{ id: 'P1', name: 'Mix', images: [], tracks: { total: 12 } }] }, 'api.spotify.com/v1/me': ME });
    const { body } = await link();
    const lib = (await call('GET', '/api/spotify/library', body.token)).body;
    expect(lib.tracks).toHaveLength(1); expect(lib.albums).toEqual([]); expect(lib.playlists[0]).toMatchObject({ id: 'spotify:playlist:P1', title: 'Mix', trackCount: 12 });
    expect(lib.errors).toEqual([{ provider: 'spotify', status: 403, message: expect.stringMatching(/allowlist/) }]);
  });
  it('search includes Spotify only for connected users, uncached; other users never see it', async () => {
    const { call, link, calls } = await setup({ 'accounts.spotify.com/api/token': tokenOk, 'api.spotify.com/v1/me': ME, 'api.spotify.com/v1/search': { tracks: { items: [sTrack({ name: 'glass hours' })] } } });
    const anon = (await call('GET', '/api/search?q=glass')).body;
    expect(anon.items.every((t: any) => t.provider === 'mock')).toBe(true);
    const { body } = await link();
    const r = (await call('GET', '/api/search?q=glass', body.token)).body;
    expect(r.items.map((t: any) => t.provider).sort()).toEqual(['mock', 'spotify']);
    await call('GET', '/api/search?q=glass', body.token);
    expect(calls.filter((c) => c.includes('/v1/search'))).toHaveLength(2);                   // not cached
    expect((await call('GET', '/api/providers', body.token)).body.providers.map((p: any) => p.provider)).toContain('spotify');
    expect((await call('GET', '/api/providers')).body.providers.map((p: any) => p.provider)).not.toContain('spotify');
  });
  it('spotify ids without a connected account -> 401 with a clear message; Spotify 429 passes Retry-After through', async () => {
    const { call, link } = await setup({ 'accounts.spotify.com/api/token': tokenOk, 'api.spotify.com/v1/me': ME, 'api.spotify.com/v1/albums': () => new Response('{}', { status: 429, headers: { 'retry-after': '45' } }) });
    const noLink = await call('GET', '/api/albums/spotify:album:X'); expect(noLink.status).toBe(401); expect(noLink.body.error).toMatch(/Connect your Spotify/);
    const { body } = await link();
    const r = await call('GET', '/api/albums/spotify:album:X', body.token);
    expect(r.status).toBe(429); expect(r.headers['retry-after']).toBe('45');
  });
  it('play proxy validates the uri, forwards to the Web API with the user’s token, and explains 403/404', async () => {
    let status = 204;
    const { call, link, calls, inits } = await setup({ '/v1/me/player/play': () => new Response(null, { status }), 'accounts.spotify.com/api/token': tokenOk, 'api.spotify.com/v1/me': ME });
    const { body } = await link();
    expect((await call('POST', '/api/spotify/play', body.token, { deviceId: 'd', uri: 'spotify:track:../../x' })).status).toBe(400);
    expect((await call('POST', '/api/spotify/play', body.token, { uri: 'spotify:track:T1' })).body.error).toMatch(/No Spotify player device/);   // missing device is explained, not a generic 400
    expect((await call('POST', '/api/spotify/play', body.token, { deviceId: 'dev1', uri: 'spotify:track:T1', positionMs: 5000 })).status).toBe(200);
    const i = calls.findIndex((c) => c.includes('/me/player/play'));
    expect(calls[i]).toContain('device_id=dev1'); expect(inits[i]!.method).toBe('PUT'); expect(JSON.parse(inits[i]!.body as string)).toEqual({ uris: ['spotify:track:T1'], position_ms: 5000 });
    status = 403; expect((await call('POST', '/api/spotify/play', body.token, { deviceId: 'dev1', uri: 'spotify:track:T1' })).body.error).toMatch(/Premium/);
    status = 404; expect((await call('POST', '/api/spotify/play', body.token, { deviceId: 'dev1', uri: 'spotify:track:T1' })).status).toBe(404);
  });
});

describe('SPOTIFY_CONTENT flag (compliance kill switch)', () => {
  it('off: the catalog never includes Spotify, the playback/library routes refuse, config says so', async () => {
    const { call } = await setup({}, { spotifyContent: false });
    const demoToken = (await call('POST', '/api/auth/demo', undefined, { name: 'D' })).body.token as string;
    expect((await call('GET', '/api/config')).body).toMatchObject({ spotify: { content: false } });
    for (const [m, u] of [['GET', '/api/spotify/token'], ['GET', '/api/spotify/library'], ['POST', '/api/spotify/play']] as const) {
      const r = await call(m, u, demoToken); expect(r.status).toBe(403); expect(r.body.error).toMatch(/switched off/);
    }
  });
  it('defaults to on; "false" turns Spotify content off and leaves sign-in config intact', async () => {
    const { loadConfig } = await import('../src/config');
    expect(loadConfig({}).spotifyContent).toBe(true);
    expect(loadConfig({ SPOTIFY_CONTENT: 'false' }).spotifyContent).toBe(false);
  });
});

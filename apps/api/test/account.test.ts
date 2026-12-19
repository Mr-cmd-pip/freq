import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { decrypt, encrypt } from '../src/auth';
import { loadConfig } from '../src/config';
import { MockProvider } from '../src/providers/mock';
import { freshDb } from './helpers';

let app: ReturnType<typeof buildApp>;
const cfg = { ...loadConfig({}), offlineDemo: true };
beforeEach(async () => { app = buildApp(cfg, await freshDb(), [new MockProvider()]); });

const call = async (method: string, url: string, token?: string, body?: unknown) => {
  const r = await app.request(url, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
  return { status: r.status, body: (await r.json().catch(() => ({}))) as Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
};
const signup = async (name = 'Ada') => (await call('POST', '/api/auth/demo', undefined, { name })).body as { token: string; user: { id: number } };
const track = (id: string, title = id) => ({ id, title, provider: 'mock', artists: [{ name: 'X' }], durationMs: 1000, playback: { kind: 'none', reason: 'x' }, alternates: [{ id: 'big' }], attribution: { provider: 'mock', label: 'm' } });

describe('crypto helpers (Web Crypto)', () => {
  it('AES-GCM round-trips and detects tampering / wrong key', async () => {
    const e = await encrypt('secret', 'refresh-token');
    expect(await decrypt('secret', e)).toBe('refresh-token');
    await expect(decrypt('other', e)).rejects.toThrow();
    await expect(decrypt('secret', e.slice(0, -3) + 'AAA')).rejects.toThrow();
    expect(await encrypt('secret', 'refresh-token')).not.toBe(e); // fresh IV each time
  });
});

describe('sessions', () => {
  it('demo sign-in -> me -> logout invalidates the token', async () => {
    const { token, user } = await signup('Grace');
    expect((await call('GET', '/api/me', token)).body.user).toMatchObject({ id: user.id, displayName: 'Grace', spotifyLinked: false });
    await call('POST', '/api/auth/logout', token);
    expect((await call('GET', '/api/me', token)).status).toBe(401);
  });
  it('the demo sign-in does not exist outside the offline demo (404)', async () => {
    const prod = buildApp({ ...cfg, offlineDemo: false }, await freshDb(), [new MockProvider()]);
    expect((await prod.request('/api/auth/demo', { method: 'POST' })).status).toBe(404);
  });
  it('there are no password endpoints', async () => {
    for (const p of ['/api/auth/register', '/api/auth/login']) expect((await call('POST', p, undefined, { email: 'a@b.co', password: 'correct horse' })).status).toBe(404);
  });
  it('never returns secrets in user objects', async () => {
    expect(JSON.stringify((await call('POST', '/api/auth/demo', undefined, { name: 'x' })).body.user)).not.toMatch(/hash|refresh|token/i);
  });
  it('library endpoints require a session', async () => {
    for (const u of ['/api/me/likes', '/api/me/albums', '/api/me/history', '/api/me/playlists']) expect((await call('GET', u)).status).toBe(401);
    expect((await call('GET', '/api/me/likes', 'garbage')).status).toBe(401);
  });
});

describe('likes, saved albums, history', () => {
  it('like / list newest-first / unlike; snapshot keeps one playable non-Spotify alternate; bad payloads rejected', async () => {
    const { token } = await signup();
    await call('PUT', '/api/me/likes', token, { track: track('mock:1', 'One') });
    await call('PUT', '/api/me/likes', token, { track: track('mock:2', 'Two') });
    await call('PUT', '/api/me/likes', token, { track: track('mock:2', 'Two again') }); // idempotent upsert
    const list = (await call('GET', '/api/me/likes', token)).body.items as Array<{ id: string; alternates?: unknown }>;
    expect(list.map((t) => t.id).sort()).toEqual(['mock:1', 'mock:2']);
    expect(list.every((t) => !('alternates' in t))).toBe(true); // the test track's alternate is unplayable ('big'), so it's dropped
    await call('PUT', '/api/me/likes', token, { track: { ...track('sp:1'), provider: 'spotify', alternates: [{ id: 'unplayable', provider: 'mock', playback: { kind: 'none', reason: 'x' } }, { id: 'sp-alt', provider: 'spotify', playback: { kind: 'spotify', uri: 'u' } }, { id: 'dz:1', provider: 'jamendo', title: 'x', playback: { kind: 'full', url: 'u' }, alternates: [{ id: 'nested' }] }] } });
    // Phase 3: Spotify rows are stored as ids only; with no Spotify link to hydrate from, the row is kept and shown as unavailable (never dropped)
    const kept = ((await call('GET', '/api/me/likes', token)).body.items as Array<{ id: string; title: string; alternates?: unknown; attribution: { url: string } }>).find((t) => t.id === 'sp:1')!;
    expect(kept.title).toBe('Spotify track, unavailable'); expect(kept).not.toHaveProperty('alternates');
    expect(kept.attribution.url).toContain('open.spotify.com/track/');
    await call('DELETE', '/api/me/likes/sp:1', token);
    await call('DELETE', '/api/me/likes/mock:1', token);
    expect(((await call('GET', '/api/me/likes', token)).body.items as unknown[]).length).toBe(1);
    expect((await call('PUT', '/api/me/likes', token, { track: { nope: 1 } })).status).toBe(400);
    expect((await call('PUT', '/api/me/likes', token, { track: { ...track('x'), blob: 'a'.repeat(30_000) } })).status).toBe(400);
  });
  it('users cannot see or delete each other’s library', async () => {
    const a = await signup('A'), b = await signup('B');
    await call('PUT', '/api/me/likes', a.token, { track: track('mock:1') });
    expect((await call('GET', '/api/me/likes', b.token)).body.items).toEqual([]);
    await call('DELETE', '/api/me/likes/mock:1', b.token);
    expect(((await call('GET', '/api/me/likes', a.token)).body.items as unknown[]).length).toBe(1);
  });
  it('saved albums strip embedded tracks', async () => {
    const { token } = await signup();
    await call('PUT', '/api/me/albums', token, { album: { id: 'mock:album:1', title: 'Neon', tracks: [track('t')] } });
    const [al] = (await call('GET', '/api/me/albums', token)).body.items as Array<Record<string, unknown>>;
    expect(al).toMatchObject({ id: 'mock:album:1' }); expect(al).not.toHaveProperty('tracks');
  });
  it('history is unique per track, newest first, capped at 50', async () => {
    const { token } = await signup();
    for (let i = 0; i < 55; i++) await call('POST', '/api/me/history', token, { track: track(`t${i}`) });
    await call('POST', '/api/me/history', token, { track: track('t10') }); // replay moves to the top
    const ids = ((await call('GET', '/api/me/history', token)).body.items as Array<{ id: string }>).map((t) => t.id);
    expect(ids).toHaveLength(50); expect(ids[0]).toBe('t10'); expect(new Set(ids).size).toBe(50);
    expect(ids).not.toContain('t0');
  });
});

describe('playlists', () => {
  it('create, add, reorder, remove, rename, delete', async () => {
    const { token } = await signup();
    const pl = (await call('POST', '/api/me/playlists', token, { name: '  Road trip ' })).body as { id: number; name: string };
    expect(pl.name).toBe('Road trip');
    const ids: number[] = [];
    for (const n of ['a', 'b', 'c']) ids.push((await call('POST', `/api/me/playlists/${pl.id}/tracks`, token, { track: track(`mock:${n}`, n) })).body.itemId);
    const titles = async () => ((await call('GET', `/api/me/playlists/${pl.id}`, token)).body.items as Array<{ track: { title: string } }>).map((i) => i.track.title);
    expect(await titles()).toEqual(['a', 'b', 'c']);
    expect((await call('PUT', `/api/me/playlists/${pl.id}/order`, token, { itemIds: [ids[2], ids[0], ids[1]] })).status).toBe(200);
    expect(await titles()).toEqual(['c', 'a', 'b']);
    await call('DELETE', `/api/me/playlists/${pl.id}/tracks/${ids[0]}`, token);
    expect(await titles()).toEqual(['c', 'b']);
    await call('PATCH', `/api/me/playlists/${pl.id}`, token, { name: 'Renamed' });
    expect(((await call('GET', '/api/me/playlists', token)).body.items as Array<{ name: string; trackCount: number }>)[0]).toMatchObject({ name: 'Renamed', trackCount: 2 });
    await call('DELETE', `/api/me/playlists/${pl.id}`, token);
    expect((await call('GET', `/api/me/playlists/${pl.id}`, token)).status).toBe(404);
  });
  it('reorder must be an exact permutation (no duplicates, missing or foreign ids)', async () => {
    const a = await signup('A'), b = await signup('B');
    const pa = (await call('POST', '/api/me/playlists', a.token, { name: 'A' })).body.id, pb = (await call('POST', '/api/me/playlists', b.token, { name: 'B' })).body.id;
    const i1 = (await call('POST', `/api/me/playlists/${pa}/tracks`, a.token, { track: track('x') })).body.itemId;
    const i2 = (await call('POST', `/api/me/playlists/${pa}/tracks`, a.token, { track: track('y') })).body.itemId;
    const foreign = (await call('POST', `/api/me/playlists/${pb}/tracks`, b.token, { track: track('z') })).body.itemId;
    for (const itemIds of [[i1], [i1, i1], [i1, foreign], [i1, i2, foreign], 'x']) expect((await call('PUT', `/api/me/playlists/${pa}/order`, a.token, { itemIds })).status).toBe(400);
    expect(((await call('GET', `/api/me/playlists/${pb}`, b.token)).body.items as unknown[]).length).toBe(1); // untouched
  });
  it('other users get 404 on read, write, delete', async () => {
    const a = await signup('A'), b = await signup('B');
    const pid = (await call('POST', '/api/me/playlists', a.token, { name: 'Mine' })).body.id;
    for (const [m, u, body] of [['GET', `/api/me/playlists/${pid}`], ['PATCH', `/api/me/playlists/${pid}`, { name: 'x' }], ['DELETE', `/api/me/playlists/${pid}`], ['POST', `/api/me/playlists/${pid}/tracks`, { track: track('q') }]] as const)
      expect((await call(m, u, b.token, body)).status).toBe(404);
    expect((await call('GET', `/api/me/playlists/${pid}`, a.token)).status).toBe(200);
  });
  it('rejects empty names and non-numeric ids', async () => {
    const { token } = await signup();
    expect((await call('POST', '/api/me/playlists', token, { name: '   ' })).status).toBe(400);
    expect((await call('GET', '/api/me/playlists/abc', token)).status).toBe(404);
  });
});

describe('D1-specific limits', () => {
  it('reordering a 150-item playlist works (one bound parameter for the list; D1 caps bound params at 100)', async () => {
    const { token } = await signup();
    const pid = (await call('POST', '/api/me/playlists', token, { name: 'Big' })).body.id;
    const ids: number[] = [];
    for (let i = 0; i < 150; i++) ids.push((await call('POST', `/api/me/playlists/${pid}/tracks`, token, { track: track(`mock:${i}`, `t${i}`) })).body.itemId);
    const reversed = [...ids].reverse();
    expect((await call('PUT', `/api/me/playlists/${pid}/order`, token, { itemIds: reversed })).status).toBe(200);
    const got = ((await call('GET', `/api/me/playlists/${pid}`, token)).body.items as Array<{ itemId: number }>).map((i) => i.itemId);
    expect(got).toEqual(reversed);
  }, 60_000);
});

import { hydrate, scrubSpotifyRows } from '../src/spotifyRows';
import { likes } from '../src/schema';
import type { SpotifyProvider } from '../src/providers/spotify';
describe('Spotify rows are ids only', () => {
  const full = { id: 'spotify:AAA', provider: 'spotify', title: 'Secret Title', artists: [{ name: 'Someone' }], durationMs: 1, artworkUrl: 'https://i.scdn.co/x', playback: { kind: 'spotify', uri: 'spotify:track:AAA' }, attribution: { provider: 'spotify', label: 'Spotify', url: 'u' } };
  it('nothing but the id is written for a Spotify track', async () => {
    const { token } = await signup();
    await call('PUT', '/api/me/likes', token, { track: full });
    const list = (await call('GET', '/api/me/likes', token)).body.items as Array<Record<string, unknown>>;
    expect(JSON.stringify(list)).not.toContain('Secret Title'); expect(JSON.stringify(list)).not.toContain('i.scdn.co');
  });
  it('hydrate batches ids (50 per call), keeps non-Spotify rows, and keeps rows Spotify can no longer resolve', async () => {
    const calls: string[][] = [];
    const sp = { tracksByIds: async (ids: string[]) => { calls.push(ids); return ids.filter((i) => i !== 'GONE').map((i) => ({ id: `spotify:${i}`, provider: 'spotify', title: `T ${i}` })); } } as unknown as SpotifyProvider;
    const rows = [...Array.from({ length: 120 }, (_, i) => ({ id: `spotify:${i}`, provider: 'spotify' })), { id: 'spotify:GONE', provider: 'spotify' }, { id: 'mock:1', provider: 'mock', title: 'kept' }];
    const out = await hydrate(rows, 'track', sp) as Array<{ id: string; title: string }>;
    expect(calls.map((c) => c.length)).toEqual([50, 50, 21]);
    expect(out.length).toBe(rows.length); expect(out[0]!.title).toBe('T 0');
    expect(out.find((r) => r.id === 'spotify:GONE')!.title).toBe('Spotify track, unavailable');
    expect(out.at(-1)!.title).toBe('kept');
  });
  it('a failing Spotify call degrades to placeholders, never an error', async () => {
    const sp = { tracksByIds: async () => { throw new Error('boom'); } } as unknown as SpotifyProvider;
    const out = await hydrate([{ id: 'spotify:1', provider: 'spotify' }], 'track', sp) as unknown as Array<{ title: string }>;
    expect(out[0]!.title).toBe('Spotify track, unavailable');
  });
  it('the scrub migration rewrites old full rows to ids, is idempotent, and leaves other providers alone', async () => {
    const db = await freshDb(); const app2 = buildApp(cfg, db, [new MockProvider()]);
    const r = await app2.request('/api/auth/demo', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Z' }) });
    const { user } = await r.json() as { user: { id: number } };
    await db.insert(likes).values([{ userId: user.id, trackId: 'spotify:AAA', json: JSON.stringify(full), addedAt: 1 }, { userId: user.id, trackId: 'mock:1', json: JSON.stringify({ id: 'mock:1', provider: 'mock', title: 'Keep me' }), addedAt: 2 }]).run();
    expect(await scrubSpotifyRows(db)).toBe(1);
    expect(await scrubSpotifyRows(db)).toBe(0);
    const rows = await db.select().from(likes).all();
    expect(rows.map((x) => x.json).join()).not.toContain('Secret Title'); expect(rows.map((x) => x.json).join()).toContain('Keep me');
  });
});

describe('data export and account deletion', () => {
  it('exports everything the user stored (no secrets) and deletes it all, leaving other users untouched', async () => {
    const a = await signup('Ada'), b = await signup('Bob');
    await call('PUT', '/api/me/likes', a.token, { track: track('mock:1', 'One') }); await call('PUT', '/api/me/likes', b.token, { track: track('mock:2', 'Two') });
    const pl = (await call('POST', '/api/me/playlists', a.token, { name: 'Mix' })).body as { id: number };
    await call('POST', `/api/me/playlists/${pl.id}/tracks`, a.token, { track: track('mock:1', 'One') });
    await call('POST', '/api/me/history', a.token, { track: track('mock:1', 'One') });
    const ex = await call('GET', '/api/me/export', a.token);
    expect(ex.status).toBe(200); expect(ex.body.likes).toHaveLength(1); expect(ex.body.playlists[0]).toMatchObject({ name: 'Mix' }); expect(ex.body.playlists[0].tracks).toHaveLength(1); expect(ex.body.history).toHaveLength(1);
    expect(JSON.stringify(ex.body)).not.toMatch(/refresh|token|secret/i);
    expect((await call('GET', '/api/me/export')).status).toBe(401);
    expect((await call('DELETE', '/api/me', a.token)).status).toBe(200);
    expect((await call('GET', '/api/me', a.token)).status).toBe(401);                                    // session is gone too
    expect((await call('GET', '/api/me/likes', b.token)).body.items).toHaveLength(1);                    // Bob keeps his
    expect((await call('DELETE', '/api/me')).status).toBe(401);
  });
});

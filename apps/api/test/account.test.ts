import { beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app';
import { createLimiter, decrypt, encrypt, hashPassword, verifyPassword } from '../src/auth';
import { loadConfig } from '../src/config';
import { MockProvider } from '../src/providers/mock';

let app: FastifyInstance;
beforeEach(() => { app = buildApp({ ...loadConfig({}), offlineDemo: true, dbPath: ':memory:' }, [new MockProvider()]); });

const call = async (method: string, url: string, token?: string, body?: unknown) => {
  const r = await app.inject({ method: method as 'GET', url, headers: token ? { authorization: `Bearer ${token}` } : {}, payload: body as object });
  return { status: r.statusCode, body: r.json() as Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
};
const signup = async (email = 'a@example.com', password = 'correct horse') => (await call('POST', '/api/auth/register', undefined, { email, password })).body as { token: string; user: { id: number } };
const track = (id: string, title = id) => ({ id, title, provider: 'mock', artists: [{ name: 'X' }], durationMs: 1000, playback: { kind: 'none', reason: 'x' }, alternates: [{ id: 'big' }], attribution: { provider: 'mock', label: 'm' } });

describe('crypto helpers', () => {
  it('scrypt hash verifies, rejects wrong pw, and is salted', async () => {
    const h = await hashPassword('hunter2hunter2');
    expect(await verifyPassword('hunter2hunter2', h)).toBe(true);
    expect(await verifyPassword('nope-nope-nope', h)).toBe(false);
    expect(await verifyPassword('x', null)).toBe(false);
    expect(await hashPassword('hunter2hunter2')).not.toBe(h);
  });
  it('AES-GCM round-trips and detects tampering / wrong key', () => {
    const e = encrypt('secret', 'refresh-token');
    expect(decrypt('secret', e)).toBe('refresh-token');
    expect(() => decrypt('other', e)).toThrow();
    expect(() => decrypt('secret', e.slice(0, -2) + 'AA')).toThrow();
  });
  it('limiter allows N then blocks until the window resets', () => {
    let t = 0; const lim = createLimiter(2, 1000, () => t);
    expect([lim('k'), lim('k'), lim('k')]).toEqual([true, true, false]);
    expect(lim('other')).toBe(true);
    t = 1001; expect(lim('k')).toBe(true);
  });
});

describe('auth', () => {
  it('register -> me -> logout invalidates the token', async () => {
    const { token, user } = await signup();
    expect((await call('GET', '/api/me', token)).body.user).toMatchObject({ id: user.id, email: 'a@example.com', spotifyLinked: false });
    await call('POST', '/api/auth/logout', token);
    expect((await call('GET', '/api/me', token)).status).toBe(401);
  });
  it('validates input, normalizes email case, rejects duplicates', async () => {
    expect((await call('POST', '/api/auth/register', undefined, { email: 'nope', password: 'correct horse' })).status).toBe(400);
    expect((await call('POST', '/api/auth/register', undefined, { email: 'a@example.com', password: 'short' })).status).toBe(400);
    await signup('Mixed@Example.com');
    expect((await call('POST', '/api/auth/register', undefined, { email: 'mixed@example.com', password: 'correct horse' })).status).toBe(409);
    expect((await call('POST', '/api/auth/login', undefined, { email: 'MIXED@example.com', password: 'correct horse' })).status).toBe(200);
  });
  it('login failures are identical for unknown email and wrong password, and are rate limited', async () => {
    await signup();
    const wrong = await call('POST', '/api/auth/login', undefined, { email: 'a@example.com', password: 'bad password' });
    const unknown = await call('POST', '/api/auth/login', undefined, { email: 'ghost@example.com', password: 'bad password' });
    expect(wrong).toEqual(unknown); expect(wrong.status).toBe(401);
    for (let i = 0; i < 12; i++) await call('POST', '/api/auth/login', undefined, { email: 'a@example.com', password: 'bad password' });
    expect((await call('POST', '/api/auth/login', undefined, { email: 'a@example.com', password: 'correct horse' })).status).toBe(429);
  });
  it('never returns password hashes or tokens in user objects', async () => {
    const { body } = await call('POST', '/api/auth/register', undefined, { email: 'b@example.com', password: 'correct horse' });
    expect(JSON.stringify(body.user)).not.toMatch(/hash|scrypt|refresh/i);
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
    await call('PUT', '/api/me/likes', token, { track: { ...track('sp:1'), provider: 'spotify', alternates: [{ id: 'unplayable', provider: 'deezer', playback: { kind: 'none', reason: 'x' } }, { id: 'sp-alt', provider: 'spotify', playback: { kind: 'spotify', uri: 'u' } }, { id: 'dz:1', provider: 'deezer', title: 'x', playback: { kind: 'preview', url: 'u' }, alternates: [{ id: 'nested' }] }] } });
    const kept = ((await call('GET', '/api/me/likes', token)).body.items as Array<{ id: string; alternates?: Array<{ id: string; alternates?: unknown }> }>).find((t) => t.id === 'sp:1')!;
    expect(kept.alternates!.map((a) => a.id)).toEqual(['dz:1']); expect(kept.alternates![0]).not.toHaveProperty('alternates');
    await call('DELETE', '/api/me/likes/sp:1', token);
    await call('DELETE', '/api/me/likes/mock:1', token);
    expect(((await call('GET', '/api/me/likes', token)).body.items as unknown[]).length).toBe(1);
    expect((await call('PUT', '/api/me/likes', token, { track: { nope: 1 } })).status).toBe(400);
    expect((await call('PUT', '/api/me/likes', token, { track: { ...track('x'), blob: 'a'.repeat(30_000) } })).status).toBe(400);
  });
  it('users cannot see or delete each other’s library', async () => {
    const a = await signup('a@example.com'), b = await signup('b@example.com');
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
    const a = await signup('a@example.com'), b = await signup('b@example.com');
    const pa = (await call('POST', '/api/me/playlists', a.token, { name: 'A' })).body.id, pb = (await call('POST', '/api/me/playlists', b.token, { name: 'B' })).body.id;
    const i1 = (await call('POST', `/api/me/playlists/${pa}/tracks`, a.token, { track: track('x') })).body.itemId;
    const i2 = (await call('POST', `/api/me/playlists/${pa}/tracks`, a.token, { track: track('y') })).body.itemId;
    const foreign = (await call('POST', `/api/me/playlists/${pb}/tracks`, b.token, { track: track('z') })).body.itemId;
    for (const itemIds of [[i1], [i1, i1], [i1, foreign], [i1, i2, foreign], 'x']) expect((await call('PUT', `/api/me/playlists/${pa}/order`, a.token, { itemIds })).status).toBe(400);
    expect(((await call('GET', `/api/me/playlists/${pb}`, b.token)).body.items as unknown[]).length).toBe(1); // untouched
  });
  it('other users get 404 on read, write, delete', async () => {
    const a = await signup('a@example.com'), b = await signup('b@example.com');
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

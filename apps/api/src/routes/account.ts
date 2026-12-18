import { and, asc, desc, eq, inArray, max, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { bearer, createLimiter, createSession, destroySession, hashPassword, publicUser, requireUser, verifyPassword } from '../auth';
import type { Db } from '../db';
import { history, likes, playlistItems, playlists, savedAlbums, users } from '../schema';

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const bad = (msg: string) => ({ error: msg });

/** A track/album snapshot from the client. We only trust its id; the rest is display data, size-capped. */
function snap(v: unknown, titleKey: 'title'): { id: string; json: string } | null {
  const o = v as Record<string, unknown> | null;
  if (!o || typeof o !== 'object' || typeof o.id !== 'string' || !o.id || o.id.length > 200 || typeof o[titleKey] !== 'string') return null;
  // Keep one playable non-Spotify alternate: a saved Spotify copy must still play for someone without Premium. (Its preview URL may be stale; the player re-fetches by id on error.)
  const alt = (Array.isArray(o.alternates) ? (o.alternates as Array<Record<string, any>>) : []).find((a) => a?.provider !== 'spotify' && ['full', 'preview'].includes(a?.playback?.kind)); // eslint-disable-line @typescript-eslint/no-explicit-any
  const json = JSON.stringify({ ...o, alternates: alt ? [{ ...alt, alternates: undefined }] : undefined });
  return json.length <= 20_000 ? { id: o.id, json } : null;
}
const parse = (json: string) => JSON.parse(json) as unknown;

export function registerAccountRoutes(app: FastifyInstance, db: Db, now: () => number = Date.now) {
  const loginLimit = createLimiter(10, 15 * 60_000), registerLimit = createLimiter(10, 60 * 60_000);

  app.post<{ Body: { email?: string; password?: string; name?: string } }>('/api/auth/register', async (req, reply) => {
    if (!registerLimit(req.ip)) return reply.code(429).send(bad('Too many sign-ups from this address. Try again later.'));
    const email = String(req.body?.email ?? '').trim().toLowerCase(), pw = String(req.body?.password ?? '');
    if (!EMAIL.test(email) || email.length > 254) return reply.code(400).send(bad('Enter a valid email address.'));
    if (pw.length < 8 || pw.length > 200) return reply.code(400).send(bad('Password must be 8–200 characters.'));
    if (db.select().from(users).where(eq(users.email, email)).get()) return reply.code(409).send(bad('An account with that email already exists.'));
    const name = String(req.body?.name ?? '').trim().slice(0, 60) || email.split('@')[0]!;
    const u = db.insert(users).values({ email, passwordHash: await hashPassword(pw), displayName: name, createdAt: now() }).returning().get();
    return { token: createSession(db, u.id), user: publicUser(u) };
  });

  app.post<{ Body: { email?: string; password?: string } }>('/api/auth/login', async (req, reply) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase(), pw = String(req.body?.password ?? '');
    if (!loginLimit(`${req.ip}|${email}`)) return reply.code(429).send(bad('Too many attempts. Try again in a few minutes.'));
    const u = db.select().from(users).where(eq(users.email, email)).get();
    const ok = await verifyPassword(pw.slice(0, 200), u?.passwordHash ?? null);
    if (!u || !ok) return reply.code(401).send(bad('Incorrect email or password.')); // same message either way
    return { token: createSession(db, u.id), user: publicUser(u) };
  });

  app.post('/api/auth/logout', async (req) => { const t = bearer(req); if (t) destroySession(db, t); return { ok: true }; });
  app.get('/api/me', async (req, reply) => { const u = requireUser(db, req, reply); return u ? { user: publicUser(u) } : undefined; });

  // ── liked songs ──
  app.get('/api/me/likes', async (req, reply) => {
    const u = requireUser(db, req, reply); if (!u) return;
    return { items: db.select().from(likes).where(eq(likes.userId, u.id)).orderBy(desc(likes.addedAt)).all().map((r) => parse(r.json)) };
  });
  app.put<{ Body: { track?: unknown } }>('/api/me/likes', async (req, reply) => {
    const u = requireUser(db, req, reply); if (!u) return;
    const s = snap(req.body?.track, 'title'); if (!s) return reply.code(400).send(bad('Invalid track.'));
    db.insert(likes).values({ userId: u.id, trackId: s.id, json: s.json, addedAt: now() }).onConflictDoUpdate({ target: [likes.userId, likes.trackId], set: { json: s.json } }).run();
    return { ok: true };
  });
  app.delete<{ Params: { id: string } }>('/api/me/likes/:id', async (req, reply) => {
    const u = requireUser(db, req, reply); if (!u) return;
    db.delete(likes).where(and(eq(likes.userId, u.id), eq(likes.trackId, req.params.id))).run();
    return { ok: true };
  });

  // ── saved albums ──
  app.get('/api/me/albums', async (req, reply) => {
    const u = requireUser(db, req, reply); if (!u) return;
    return { items: db.select().from(savedAlbums).where(eq(savedAlbums.userId, u.id)).orderBy(desc(savedAlbums.addedAt)).all().map((r) => parse(r.json)) };
  });
  app.put<{ Body: { album?: unknown } }>('/api/me/albums', async (req, reply) => {
    const u = requireUser(db, req, reply); if (!u) return;
    const raw = req.body?.album as Record<string, unknown> | undefined;
    if (raw) delete raw.tracks; // keep the snapshot small; the album page refetches tracks
    const s = snap(raw, 'title'); if (!s) return reply.code(400).send(bad('Invalid album.'));
    db.insert(savedAlbums).values({ userId: u.id, albumId: s.id, json: s.json, addedAt: now() }).onConflictDoUpdate({ target: [savedAlbums.userId, savedAlbums.albumId], set: { json: s.json } }).run();
    return { ok: true };
  });
  app.delete<{ Params: { id: string } }>('/api/me/albums/:id', async (req, reply) => {
    const u = requireUser(db, req, reply); if (!u) return;
    db.delete(savedAlbums).where(and(eq(savedAlbums.userId, u.id), eq(savedAlbums.albumId, req.params.id))).run();
    return { ok: true };
  });

  // ── recently played (unique tracks, newest first, last 50) ──
  app.get('/api/me/history', async (req, reply) => {
    const u = requireUser(db, req, reply); if (!u) return;
    return { items: db.select().from(history).where(eq(history.userId, u.id)).orderBy(desc(history.playedAt), desc(history.id)).limit(50).all().map((r) => parse(r.json)) };
  });
  app.post<{ Body: { track?: unknown } }>('/api/me/history', async (req, reply) => {
    const u = requireUser(db, req, reply); if (!u) return;
    const s = snap(req.body?.track, 'title'); if (!s) return reply.code(400).send(bad('Invalid track.'));
    db.transaction((tx) => {
      tx.delete(history).where(and(eq(history.userId, u.id), eq(history.trackId, s.id))).run();
      tx.insert(history).values({ userId: u.id, trackId: s.id, json: s.json, playedAt: now() }).run();
      tx.delete(history).where(and(eq(history.userId, u.id), sql`${history.id} NOT IN (SELECT id FROM history WHERE user_id = ${u.id} ORDER BY played_at DESC, id DESC LIMIT 50)`)).run();
    });
    return { ok: true };
  });

  // ── playlists ──
  const own = (userId: number, id: string) => { const pid = Number(id); return Number.isInteger(pid) ? db.select().from(playlists).where(and(eq(playlists.id, pid), eq(playlists.userId, userId))).get() : undefined; };
  const items = (pid: number) => db.select().from(playlistItems).where(eq(playlistItems.playlistId, pid)).orderBy(asc(playlistItems.position), asc(playlistItems.id)).all();
  const name = (v: unknown) => String(v ?? '').trim().slice(0, 100);

  app.get('/api/me/playlists', async (req, reply) => {
    const u = requireUser(db, req, reply); if (!u) return;
    const rows = db.select().from(playlists).where(eq(playlists.userId, u.id)).orderBy(desc(playlists.updatedAt)).all();
    return { items: rows.map((p) => ({ ...p, trackCount: items(p.id).length })) };
  });
  app.post<{ Body: { name?: string } }>('/api/me/playlists', async (req, reply) => {
    const u = requireUser(db, req, reply); if (!u) return;
    const n = name(req.body?.name); if (!n) return reply.code(400).send(bad('Give the playlist a name.'));
    return db.insert(playlists).values({ userId: u.id, name: n, createdAt: now(), updatedAt: now() }).returning().get();
  });
  app.get<{ Params: { id: string } }>('/api/me/playlists/:id', async (req, reply) => {
    const u = requireUser(db, req, reply); if (!u) return;
    const p = own(u.id, req.params.id); if (!p) return reply.code(404).send(bad('Playlist not found.'));
    return { ...p, items: items(p.id).map((i) => ({ itemId: i.id, track: parse(i.json) })) };
  });
  app.patch<{ Params: { id: string }; Body: { name?: string } }>('/api/me/playlists/:id', async (req, reply) => {
    const u = requireUser(db, req, reply); if (!u) return;
    const p = own(u.id, req.params.id); if (!p) return reply.code(404).send(bad('Playlist not found.'));
    const n = name(req.body?.name); if (!n) return reply.code(400).send(bad('Give the playlist a name.'));
    db.update(playlists).set({ name: n, updatedAt: now() }).where(eq(playlists.id, p.id)).run();
    return { ok: true };
  });
  app.delete<{ Params: { id: string } }>('/api/me/playlists/:id', async (req, reply) => {
    const u = requireUser(db, req, reply); if (!u) return;
    const p = own(u.id, req.params.id); if (!p) return reply.code(404).send(bad('Playlist not found.'));
    db.transaction((tx) => { tx.delete(playlistItems).where(eq(playlistItems.playlistId, p.id)).run(); tx.delete(playlists).where(eq(playlists.id, p.id)).run(); });
    return { ok: true };
  });
  app.post<{ Params: { id: string }; Body: { track?: unknown } }>('/api/me/playlists/:id/tracks', async (req, reply) => {
    const u = requireUser(db, req, reply); if (!u) return;
    const p = own(u.id, req.params.id); if (!p) return reply.code(404).send(bad('Playlist not found.'));
    const s = snap(req.body?.track, 'title'); if (!s) return reply.code(400).send(bad('Invalid track.'));
    const top = db.select({ m: max(playlistItems.position) }).from(playlistItems).where(eq(playlistItems.playlistId, p.id)).get()?.m ?? -1;
    const row = db.insert(playlistItems).values({ playlistId: p.id, position: top + 1, trackId: s.id, json: s.json }).returning().get();
    db.update(playlists).set({ updatedAt: now() }).where(eq(playlists.id, p.id)).run();
    return { itemId: row.id };
  });
  app.put<{ Params: { id: string }; Body: { itemIds?: unknown } }>('/api/me/playlists/:id/order', async (req, reply) => {
    const u = requireUser(db, req, reply); if (!u) return;
    const p = own(u.id, req.params.id); if (!p) return reply.code(404).send(bad('Playlist not found.'));
    const ids = req.body?.itemIds;
    const current = items(p.id).map((i) => i.id).sort((a, b) => a - b);
    // must be a permutation of exactly this playlist's items — can't reorder (or touch) anyone else's rows
    if (!Array.isArray(ids) || ids.length !== current.length || JSON.stringify([...ids].map(Number).sort((a, b) => a - b)) !== JSON.stringify(current)) return reply.code(400).send(bad('itemIds must list every item in the playlist exactly once.'));
    db.transaction((tx) => ids.forEach((id, i) => tx.update(playlistItems).set({ position: i }).where(and(eq(playlistItems.id, Number(id)), eq(playlistItems.playlistId, p.id))).run()));
    db.update(playlists).set({ updatedAt: now() }).where(eq(playlists.id, p.id)).run();
    return { ok: true };
  });
  app.delete<{ Params: { id: string; itemId: string } }>('/api/me/playlists/:id/tracks/:itemId', async (req, reply) => {
    const u = requireUser(db, req, reply); if (!u) return;
    const p = own(u.id, req.params.id); if (!p) return reply.code(404).send(bad('Playlist not found.'));
    db.delete(playlistItems).where(and(eq(playlistItems.playlistId, p.id), inArray(playlistItems.id, [Number(req.params.itemId)]))).run();
    return { ok: true };
  });
}

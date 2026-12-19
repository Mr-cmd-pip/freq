import { and, asc, count, desc, eq, inArray, max, sql } from 'drizzle-orm';
import type { Hono } from 'hono';
import { bearer, createSession, destroySession, publicUser } from '../auth';
import type { Config } from '../config';
import type { Db } from '../db';
import { history, likes, playlistItems, playlists, savedAlbums, sessions, users } from '../schema';
import type { SpotifyProvider } from '../providers/spotify';
import { hydrate, isSpotifyRow, stubFor } from '../spotifyRows';
import { body, withUser } from './util';

const bad = (msg: string) => ({ error: msg });

/** A track/album snapshot from the client. We only trust its id; the rest is display data, size-capped. */
function snap(v: unknown, kind: 'track' | 'album' = 'track'): { id: string; json: string } | null {
  const o = v as Record<string, unknown> | null;
  if (!o || typeof o !== 'object' || typeof o.id !== 'string' || !o.id || o.id.length > 200 || typeof o.title !== 'string') return null;
  if (isSpotifyRow(o)) return { id: o.id as string, json: JSON.stringify(stubFor(o as { id: string }, kind)) };   // Spotify: ids only
  // Keep one playable non-Spotify alternate: a saved Spotify copy must still play for someone without Premium. 
  const alt = (Array.isArray(o.alternates) ? (o.alternates as Array<Record<string, any>>) : []).find((a) => a?.provider !== 'spotify' && a?.playback?.kind === 'full'); // eslint-disable-line @typescript-eslint/no-explicit-any
  const json = JSON.stringify({ ...o, alternates: alt ? [{ ...alt, alternates: undefined }] : undefined });
  return json.length <= 20_000 ? { id: o.id, json } : null;
}
const parse = (json: string) => JSON.parse(json) as unknown;

/** `spotifyFor(user)` returns a provider acting as that user (for hydrating id-only Spotify rows) or null when they have no Spotify link. */
export function registerAccountRoutes(app: Hono, db: Db, cfg: Config, now: () => number = Date.now, spotifyFor: (u: { id: number; spotifyId?: string | null }) => SpotifyProvider | null = () => null) {
  // Accounts are Spotify (see routes/spotify.ts). The demo sign-in exists only with the offline demo catalog, so tests and demos have a user without Spotify.
  app.post('/api/auth/demo', async (c) => {
    if (!cfg.offlineDemo) return c.json(bad('Not found.'), 404);
    const name = String((await body<{ name: string }>(c)).name ?? '').trim().slice(0, 60) || 'Demo listener';
    const u = await db.insert(users).values({ displayName: name, createdAt: now() }).returning().get();
    return c.json({ token: await createSession(db, u.id), user: publicUser(u) });
  });
  app.post('/api/auth/logout', async (c) => { const t = bearer(c.req.raw); if (t) await destroySession(db, t); return c.json({ ok: true }); });
  /** Everything stored about the signed-in user, as JSON. Spotify rows are the id-only stubs we keep; no tokens or secrets are included. */
  app.get('/api/me/export', withUser(db, async (c, u) => {
    const pls = await db.select().from(playlists).where(eq(playlists.userId, u.id)).all();
    const its = pls.length ? await db.select().from(playlistItems).where(inArray(playlistItems.playlistId, pls.map((p) => p.id))).orderBy(asc(playlistItems.position)).all() : [];
    c.header('Content-Disposition', 'attachment; filename="freq-account-data.json"');
    return c.json({
      app: 'freq', kind: 'account-export', exportedAt: new Date(now()).toISOString(),
      profile: { displayName: u.displayName, createdAt: new Date(u.createdAt).toISOString(), spotifyLinked: !!u.spotifyId },
      likes: (await db.select().from(likes).where(eq(likes.userId, u.id)).all()).map((r) => parse(r.json)),
      albums: (await db.select().from(savedAlbums).where(eq(savedAlbums.userId, u.id)).all()).map((r) => parse(r.json)),
      history: (await db.select().from(history).where(eq(history.userId, u.id)).all()).map((r) => ({ playedAt: new Date(r.playedAt).toISOString(), track: parse(r.json) })),
      playlists: pls.map((p) => ({ name: p.name, tracks: its.filter((i) => i.playlistId === p.id).map((i) => parse(i.json)) })),
    });
  }));
  /** Permanent account deletion. The user row goes last, so a failure part-way leaves a working account to retry from. */
  app.delete('/api/me', withUser(db, async (c, u) => {
    const ids = (await db.select({ id: playlists.id }).from(playlists).where(eq(playlists.userId, u.id)).all()).map((p) => p.id);
    for (let i = 0; i < ids.length; i += 50) await db.delete(playlistItems).where(inArray(playlistItems.playlistId, ids.slice(i, i + 50))).run();
    await db.delete(playlists).where(eq(playlists.userId, u.id)).run();
    await db.delete(likes).where(eq(likes.userId, u.id)).run();
    await db.delete(savedAlbums).where(eq(savedAlbums.userId, u.id)).run();
    await db.delete(history).where(eq(history.userId, u.id)).run();
    await db.delete(sessions).where(eq(sessions.userId, u.id)).run();
    await db.delete(users).where(eq(users.id, u.id)).run();
    return c.json({ ok: true });
  }));
  app.get('/api/me', withUser(db, (c, u) => c.json({ user: publicUser(u) })));

  // ── liked songs ──
  app.get('/api/me/likes', withUser(db, async (c, u) =>
    c.json({ items: await hydrate((await db.select().from(likes).where(eq(likes.userId, u.id)).orderBy(desc(likes.addedAt)).all()).map((r) => parse(r.json)), 'track', spotifyFor(u)) })));
  app.put('/api/me/likes', withUser(db, async (c, u) => {
    const s = snap((await body<{ track: unknown }>(c)).track); if (!s) return c.json(bad('Invalid track.'), 400);
    await db.insert(likes).values({ userId: u.id, trackId: s.id, json: s.json, addedAt: now() }).onConflictDoUpdate({ target: [likes.userId, likes.trackId], set: { json: s.json } }).run();
    return c.json({ ok: true });
  }));
  app.delete('/api/me/likes/:id', withUser(db, async (c, u) => {
    await db.delete(likes).where(and(eq(likes.userId, u.id), eq(likes.trackId, c.req.param('id')!))).run();
    return c.json({ ok: true });
  }));

  // ── saved albums ──
  app.get('/api/me/albums', withUser(db, async (c, u) =>
    c.json({ items: await hydrate((await db.select().from(savedAlbums).where(eq(savedAlbums.userId, u.id)).orderBy(desc(savedAlbums.addedAt)).all()).map((r) => parse(r.json)), 'album', spotifyFor(u)) })));
  app.put('/api/me/albums', withUser(db, async (c, u) => {
    const raw = (await body<{ album: Record<string, unknown> }>(c)).album;
    if (raw && typeof raw === 'object') delete raw.tracks; // keep the snapshot small; the album page refetches tracks
    const s = snap(raw, 'album'); if (!s) return c.json(bad('Invalid album.'), 400);
    await db.insert(savedAlbums).values({ userId: u.id, albumId: s.id, json: s.json, addedAt: now() }).onConflictDoUpdate({ target: [savedAlbums.userId, savedAlbums.albumId], set: { json: s.json } }).run();
    return c.json({ ok: true });
  }));
  app.delete('/api/me/albums/:id', withUser(db, async (c, u) => {
    await db.delete(savedAlbums).where(and(eq(savedAlbums.userId, u.id), eq(savedAlbums.albumId, c.req.param('id')!))).run();
    return c.json({ ok: true });
  }));

  // ── recently played (unique tracks, newest first, last 50) ──
  app.get('/api/me/history', withUser(db, async (c, u) =>
    c.json({ items: await hydrate((await db.select().from(history).where(eq(history.userId, u.id)).orderBy(desc(history.playedAt), desc(history.id)).limit(50).all()).map((r) => parse(r.json)), 'track', spotifyFor(u)) })));
  app.post('/api/me/history', withUser(db, async (c, u) => {
    const s = snap((await body<{ track: unknown }>(c)).track); if (!s) return c.json(bad('Invalid track.'), 400);
    // Three statements, not a transaction (D1 has none). A failure between them can at worst leave history briefly un-trimmed.
    await db.delete(history).where(and(eq(history.userId, u.id), eq(history.trackId, s.id))).run();
    await db.insert(history).values({ userId: u.id, trackId: s.id, json: s.json, playedAt: now() }).run();
    await db.delete(history).where(and(eq(history.userId, u.id), sql`${history.id} NOT IN (SELECT id FROM history WHERE user_id = ${u.id} ORDER BY played_at DESC, id DESC LIMIT 50)`)).run();
    return c.json({ ok: true });
  }));

  // ── playlists ──
  const own = async (userId: number, id: string) => { const pid = Number(id); return Number.isInteger(pid) ? db.select().from(playlists).where(and(eq(playlists.id, pid), eq(playlists.userId, userId))).get() : undefined; };
  const items = (pid: number) => db.select().from(playlistItems).where(eq(playlistItems.playlistId, pid)).orderBy(asc(playlistItems.position), asc(playlistItems.id)).all();
  const name = (v: unknown) => String(v ?? '').trim().slice(0, 100);
  const nf = (c: import('hono').Context) => c.json(bad('Playlist not found.'), 404);

  app.get('/api/me/playlists', withUser(db, async (c, u) => {
    const rows = await db.select({ id: playlists.id, userId: playlists.userId, name: playlists.name, createdAt: playlists.createdAt, updatedAt: playlists.updatedAt, trackCount: count(playlistItems.id) })
      .from(playlists).leftJoin(playlistItems, eq(playlistItems.playlistId, playlists.id)).where(eq(playlists.userId, u.id)).groupBy(playlists.id).orderBy(desc(playlists.updatedAt)).all();
    return c.json({ items: rows });
  }));
  app.post('/api/me/playlists', withUser(db, async (c, u) => {
    const n = name((await body<{ name: string }>(c)).name); if (!n) return c.json(bad('Give the playlist a name.'), 400);
    return c.json(await db.insert(playlists).values({ userId: u.id, name: n, createdAt: now(), updatedAt: now() }).returning().get());
  }));
  app.get('/api/me/playlists/:id', withUser(db, async (c, u) => {
    const p = await own(u.id, c.req.param('id')!); if (!p) return nf(c);
    const rows = await items(p.id), tracks = await hydrate(rows.map((i) => parse(i.json)), 'track', spotifyFor(u));
    return c.json({ ...p, items: rows.map((i, n) => ({ itemId: i.id, track: tracks[n] })) });
  }));
  app.patch('/api/me/playlists/:id', withUser(db, async (c, u) => {
    const p = await own(u.id, c.req.param('id')!); if (!p) return nf(c);
    const n = name((await body<{ name: string }>(c)).name); if (!n) return c.json(bad('Give the playlist a name.'), 400);
    await db.update(playlists).set({ name: n, updatedAt: now() }).where(eq(playlists.id, p.id)).run();
    return c.json({ ok: true });
  }));
  app.delete('/api/me/playlists/:id', withUser(db, async (c, u) => {
    const p = await own(u.id, c.req.param('id')!); if (!p) return nf(c);
    await db.delete(playlistItems).where(eq(playlistItems.playlistId, p.id)).run();
    await db.delete(playlists).where(eq(playlists.id, p.id)).run();
    return c.json({ ok: true });
  }));
  app.post('/api/me/playlists/:id/tracks', withUser(db, async (c, u) => {
    const p = await own(u.id, c.req.param('id')!); if (!p) return nf(c);
    const s = snap((await body<{ track: unknown }>(c)).track); if (!s) return c.json(bad('Invalid track.'), 400);
    const top = (await db.select({ m: max(playlistItems.position) }).from(playlistItems).where(eq(playlistItems.playlistId, p.id)).get())?.m ?? -1;
    const row = await db.insert(playlistItems).values({ playlistId: p.id, position: top + 1, trackId: s.id, json: s.json }).returning().get();
    await db.update(playlists).set({ updatedAt: now() }).where(eq(playlists.id, p.id)).run();
    return c.json({ itemId: row.id });
  }));
  app.put('/api/me/playlists/:id/order', withUser(db, async (c, u) => {
    const p = await own(u.id, c.req.param('id')!); if (!p) return nf(c);
    const ids = (await body<{ itemIds: unknown }>(c)).itemIds;
    const current = (await items(p.id)).map((i) => i.id).sort((a, b) => a - b);
    // must be a permutation of exactly this playlist's items — can't reorder (or touch) anyone else's rows
    if (!Array.isArray(ids) || ids.length !== current.length || JSON.stringify(ids.map(Number).sort((a, b) => a - b)) !== JSON.stringify(current)) return c.json(bad('itemIds must list every item in the playlist exactly once.'), 400);
    // One atomic statement with ONE bound parameter for the list (D1 caps bound params at 100/statement, and has no transactions).
    await db.run(sql`UPDATE playlist_items SET position = (SELECT je.key FROM json_each(${JSON.stringify(ids.map(Number))}) je WHERE je.value = playlist_items.id) WHERE playlist_id = ${p.id}`);
    await db.update(playlists).set({ updatedAt: now() }).where(eq(playlists.id, p.id)).run();
    return c.json({ ok: true });
  }));
  app.delete('/api/me/playlists/:id/tracks/:itemId', withUser(db, async (c, u) => {
    const p = await own(u.id, c.req.param('id')!); if (!p) return nf(c);
    await db.delete(playlistItems).where(and(eq(playlistItems.playlistId, p.id), inArray(playlistItems.id, [Number(c.req.param('itemId')!)]))).run();
    return c.json({ ok: true });
  }));
}

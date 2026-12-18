import { eq } from 'drizzle-orm';
import type { Hono } from 'hono';
import { bearer, createSession, publicUser, userFromRequest } from '../auth';
import type { Config } from '../config';
import type { Db } from '../db';
import { Http, HttpError } from '../http';
import { FORBIDDEN_MSG, SpotifyProvider } from '../providers/spotify';
import { users } from '../schema';
import type { SpotifyAuth } from '../spotifyAuth';
import { body, withUser } from './util';

export function registerSpotifyRoutes(app: Hono, db: Db, cfg: Config, auth: SpotifyAuth, http: Http, now: () => number = Date.now) {
  const CONTENT_OFF = { error: 'Spotify music is switched off on this server (SPOTIFY_CONTENT=false). Signing in still works.' };
  const off = { error: 'Spotify isn’t configured on this server (SPOTIFY_CLIENT_ID and SESSION_SECRET).' };

  app.get('/api/config', (c) => c.json({ spotify: auth.enabled ? { clientId: cfg.spotifyClientId, redirectUri: cfg.spotifyRedirectUri, content: cfg.spotifyContent } : null, demo: cfg.offlineDemo }));

  /** Sign in (or link, when already signed in) with the PKCE code the browser got from Spotify. */
  app.post('/api/auth/spotify', async (c) => {
    if (!auth.enabled) return c.json(off, 503);
    const { code, codeVerifier, redirectUri } = await body<{ code: string; codeVerifier: string; redirectUri: string }>(c);
    if (!code || !codeVerifier || !redirectUri || codeVerifier.length < 43 || codeVerifier.length > 128) return c.json({ error: 'code, codeVerifier and redirectUri are required.' }, 400);
    const { refreshToken, me } = await auth.exchange(code, codeVerifier, redirectUri);
    const existing = await db.select().from(users).where(eq(users.spotifyId, me.id)).get();
    const signedIn = await userFromRequest(db, c.req.raw);
    let user;
    if (signedIn) {
      if (existing && existing.id !== signedIn.id) return c.json({ error: 'That Spotify account is already linked to a different Freq account.' }, 409);
      user = await db.update(users).set({ spotifyId: me.id }).where(eq(users.id, signedIn.id)).returning().get();
    } else user = existing ?? await db.insert(users).values({ spotifyId: me.id, displayName: me.displayName.slice(0, 60), createdAt: now() }).returning().get();
    await auth.store(user.id, refreshToken);
    user = (await db.select().from(users).where(eq(users.id, user.id)).get())!; // re-read: `linked` depends on the token we just stored
    return c.json({ token: signedIn ? bearer(c.req.raw)! : await createSession(db, user.id), user: publicUser(user) });
  });

  /** Short-lived access token for the Web Playback SDK (it must run in the browser). */
  app.get('/api/spotify/token', withUser(db, async (c, u) => {
    if (!cfg.spotifyContent) return c.json(CONTENT_OFF, 403);
    if (!u.spotifyId) return c.json({ error: 'Spotify isn’t connected to this account.' }, 409);
    c.header('Cache-Control', 'no-store');
    return c.json({ accessToken: await auth.accessTokenFor(u.id) });
  }));

  app.get('/api/spotify/library', withUser(db, async (c, u) => {
    if (!cfg.spotifyContent) return c.json(CONTENT_OFF, 403);
    if (!u.spotifyId) return c.json({ error: 'Spotify isn’t connected to this account.' }, 409);
    const sp = new SpotifyProvider(() => auth.accessTokenFor(u.id), http);
    const [t, a, p] = await Promise.allSettled([sp.savedTracks(), sp.savedAlbums(), sp.myPlaylists()]);
    const errors = [t, a, p].flatMap((r) => (r.status === 'rejected' ? [{ provider: 'spotify', status: r.reason instanceof HttpError ? r.reason.status : undefined, message: (r.reason as Error).message }] : []));
    return c.json({ tracks: t.status === 'fulfilled' ? t.value : [], albums: a.status === 'fulfilled' ? a.value : [], playlists: p.status === 'fulfilled' ? p.value : [], errors });
  }));

  /** Start playback on the SDK device (the Web API call the SDK itself can't make). */
  app.post('/api/spotify/play', withUser(db, async (c, u) => {
    if (!cfg.spotifyContent) return c.json(CONTENT_OFF, 403);
    const { deviceId, uri, positionMs } = await body<{ deviceId: string; uri: string; positionMs: number }>(c);
    if (!u.spotifyId) return c.json({ error: 'Spotify isn’t connected to this account.' }, 409);
    if (!deviceId) return c.json({ error: 'No Spotify player device: the in-browser player isn’t ready. Reload the page and try again.' }, 400);
    if (!/^spotify:track:[A-Za-z0-9]+$/.test(uri ?? '')) return c.json({ error: `Can only play Spotify tracks (spotify:track:<id>); got “${String(uri).slice(0, 60)}”.` }, 400);
    const token = await auth.accessTokenFor(u.id);
    try {
      await http.send(`https://api.spotify.com/v1/me/player/play?device_id=${encodeURIComponent(deviceId)}`, { method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ uris: [uri], position_ms: Math.max(0, Math.floor(positionMs ?? 0)) }) });
    } catch (e) {
      if (e instanceof HttpError && e.status === 403) return c.json({ error: `${FORBIDDEN_MSG} Web Playback requires Spotify Premium.` }, 403);
      if (e instanceof HttpError && e.status === 404) return c.json({ error: 'The Freq player device isn’t active on Spotify yet. Try again in a moment.' }, 404);
      if (e instanceof HttpError && e.reason === 'QUOTA_EXCEEDED') return c.json({ error: 'Spotify’s request quota for this app is used up. Try again later.' }, 429);
      throw e;
    }
    return c.json({ ok: true });
  }));
}

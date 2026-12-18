import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { bearer, createSession, publicUser, requireUser, userFromRequest } from '../auth';
import type { Config } from '../config';
import type { Db } from '../db';
import { Http, HttpError } from '../http';
import { SpotifyProvider } from '../providers/spotify';
import { users } from '../schema';
import type { SpotifyAuth } from '../spotifyAuth';

export function registerSpotifyRoutes(app: FastifyInstance, db: Db, cfg: Config, auth: SpotifyAuth, http: Http) {
  const off = (reply: import('fastify').FastifyReply) => reply.code(503).send({ error: 'Spotify isn’t configured on this server (SPOTIFY_CLIENT_ID).' });

  app.get('/api/config', async () => ({ spotify: auth.enabled ? { clientId: cfg.spotifyClientId, redirectUri: cfg.spotifyRedirectUri } : null }));

  /** Sign in (or link, when already signed in) with the PKCE code the browser got from Spotify. */
  app.post<{ Body: { code?: string; codeVerifier?: string; redirectUri?: string } }>('/api/auth/spotify', async (req, reply) => {
    if (!auth.enabled) return off(reply);
    const { code, codeVerifier, redirectUri } = req.body ?? {};
    if (!code || !codeVerifier || !redirectUri || codeVerifier.length < 43 || codeVerifier.length > 128) return reply.code(400).send({ error: 'code, codeVerifier and redirectUri are required.' });
    const { refreshToken, me } = await auth.exchange(code, codeVerifier, redirectUri);
    const existing = db.select().from(users).where(eq(users.spotifyId, me.id)).get();
    const signedIn = userFromRequest(db, req);
    let user;
    if (signedIn) {
      if (existing && existing.id !== signedIn.id) return reply.code(409).send({ error: 'That Spotify account is already linked to a different Freq account.' });
      user = db.update(users).set({ spotifyId: me.id }).where(eq(users.id, signedIn.id)).returning().get();
    } else user = existing ?? db.insert(users).values({ spotifyId: me.id, displayName: me.displayName.slice(0, 60), createdAt: Date.now() }).returning().get();
    auth.store(user.id, refreshToken);
    return { token: signedIn ? bearer(req)! : createSession(db, user.id), user: publicUser(user) };
  });

  app.delete('/api/spotify', async (req, reply) => {
    const u = requireUser(db, req, reply); if (!u) return;
    if (!u.email) return reply.code(400).send({ error: 'This account only has Spotify to sign in with. Add an email first, or just sign out.' });
    auth.disconnect(u.id); db.update(users).set({ spotifyId: null }).where(eq(users.id, u.id)).run();
    return { ok: true };
  });

  /** Short-lived access token for the Web Playback SDK (it must run in the browser). */
  app.get('/api/spotify/token', async (req, reply) => {
    const u = requireUser(db, req, reply); if (!u) return;
    if (!u.spotifyId) return reply.code(409).send({ error: 'Spotify isn’t connected to this account.' });
    reply.header('Cache-Control', 'no-store');
    return { accessToken: await auth.accessTokenFor(u.id) };
  });

  app.get('/api/spotify/library', async (req, reply) => {
    const u = requireUser(db, req, reply); if (!u) return;
    if (!u.spotifyId) return reply.code(409).send({ error: 'Spotify isn’t connected to this account.' });
    const sp = new SpotifyProvider(() => auth.accessTokenFor(u.id), http);
    const [t, a, p] = await Promise.allSettled([sp.savedTracks(), sp.savedAlbums(), sp.myPlaylists()]);
    const errors = [t, a, p].flatMap((r) => (r.status === 'rejected' ? [{ provider: 'spotify', status: r.reason instanceof HttpError ? r.reason.status : undefined, message: (r.reason as Error).message }] : []));
    return { tracks: t.status === 'fulfilled' ? t.value : [], albums: a.status === 'fulfilled' ? a.value : [], playlists: p.status === 'fulfilled' ? p.value : [], errors };
  });

  /** Start playback on the SDK device (the Web API call the SDK itself can't make). */
  app.post<{ Body: { deviceId?: string; uri?: string; positionMs?: number } }>('/api/spotify/play', async (req, reply) => {
    const u = requireUser(db, req, reply); if (!u) return;
    const { deviceId, uri, positionMs } = req.body ?? {};
    if (!u.spotifyId) return reply.code(409).send({ error: 'Spotify isn’t connected to this account.' });
    if (!deviceId || !/^spotify:track:[A-Za-z0-9]+$/.test(uri ?? '')) return reply.code(400).send({ error: 'deviceId and a spotify:track: uri are required.' });
    const token = await auth.accessTokenFor(u.id);
    try {
      await http.send(`https://api.spotify.com/v1/me/player/play?device_id=${encodeURIComponent(deviceId)}`, { method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ uris: [uri], position_ms: Math.max(0, Math.floor(positionMs ?? 0)) }) });
    } catch (e) {
      if (e instanceof HttpError && e.status === 403) return reply.code(403).send({ error: 'Spotify refused playback (403): Premium is required for the Web Playback SDK.' });
      if (e instanceof HttpError && e.status === 404) return reply.code(404).send({ error: 'The Freq player device isn’t active on Spotify yet. Try again in a moment.' });
      throw e;
    }
    return { ok: true };
  });
}

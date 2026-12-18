import { eq } from 'drizzle-orm';
import type { Config } from './config';
import { decrypt, encrypt } from './auth';
import type { Db } from './db';
import { Http, HttpError } from './http';
import { users } from './schema';

/* eslint-disable @typescript-eslint/no-explicit-any */
const TOKEN_URL = 'https://accounts.spotify.com/api/token';
export const SPOTIFY_SCOPES = ['streaming', 'user-read-email', 'user-read-private', 'user-library-read', 'playlist-read-private', 'user-read-playback-state', 'user-modify-playback-state'];

const form = (o: Record<string, string>) => ({ method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(o).toString() });

/** Authorization Code + PKCE: no client secret exists anywhere. Refresh tokens live encrypted in the DB; the browser only gets short-lived access tokens. */
export class SpotifyAuth {
  private cache = new Map<number, { token: string; exp: number }>();
  constructor(private cfg: Config, private db: Db, private http = new Http({ userAgent: 'Freq/0.1' }), private now: () => number = Date.now) {}

  get enabled() { return !!this.cfg.spotifyClientId; }

  async exchange(code: string, verifier: string, redirectUri: string): Promise<{ accessToken: string; refreshToken: string; me: { id: string; displayName: string } }> {
    if (redirectUri !== this.cfg.spotifyRedirectUri) throw new HttpError(400, 'redirect_uri does not match this server’s SPOTIFY_REDIRECT_URI.');
    let tok: any;
    try { tok = await this.http.json(TOKEN_URL, form({ grant_type: 'authorization_code', code, redirect_uri: redirectUri, client_id: this.cfg.spotifyClientId!, code_verifier: verifier })); }
    catch (e) { if (e instanceof HttpError && e.status === 400) throw new HttpError(400, 'Spotify rejected the login (the code expired or was already used). Try connecting again.'); throw e; }
    const me = await this.http.json<any>('https://api.spotify.com/v1/me', { headers: { Authorization: `Bearer ${tok.access_token}` } });
    return { accessToken: tok.access_token, refreshToken: tok.refresh_token, me: { id: me.id, displayName: me.display_name || me.id } };
  }

  store(userId: number, refreshToken: string) {
    this.db.update(users).set({ spotifyRefreshEnc: encrypt(this.cfg.sessionSecret, refreshToken) }).where(eq(users.id, userId)).run();
    this.cache.delete(userId);
  }

  /** A valid access token for this user, refreshed (and rotated, if Spotify rotates) when needed. */
  async accessTokenFor(userId: number): Promise<string> {
    const hit = this.cache.get(userId);
    if (hit && hit.exp > this.now() + 60_000) return hit.token;
    const row = this.db.select().from(users).where(eq(users.id, userId)).get();
    if (!row?.spotifyRefreshEnc) throw new HttpError(401, 'Spotify isn’t connected. Connect it from your library.');
    let refresh: string;
    try { refresh = decrypt(this.cfg.sessionSecret, row.spotifyRefreshEnc); }
    catch { this.disconnect(userId); throw new HttpError(401, 'Your Spotify connection can’t be read anymore. Please reconnect.'); }
    try {
      const tok = await this.http.json<any>(TOKEN_URL, form({ grant_type: 'refresh_token', refresh_token: refresh, client_id: this.cfg.spotifyClientId! }));
      if (tok.refresh_token && tok.refresh_token !== refresh) this.store(userId, tok.refresh_token);
      this.cache.set(userId, { token: tok.access_token, exp: this.now() + (tok.expires_in ?? 3600) * 1000 });
      return tok.access_token;
    } catch (e) {
      if (e instanceof HttpError && (e.status === 400 || e.status === 401)) { this.disconnect(userId); throw new HttpError(401, 'Your Spotify access was revoked or expired. Please reconnect.'); }
      throw e;
    }
  }

  disconnect(userId: number) { this.db.update(users).set({ spotifyRefreshEnc: null }).where(eq(users.id, userId)).run(); this.cache.delete(userId); }
}

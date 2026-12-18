import { randomBytes } from 'node:crypto';

export interface Config {
  port: number; webOrigin: string; dbPath: string; offlineDemo: boolean;
  jamendoClientId?: string; audiusEnabled: boolean; mbContact: string; musixmatchKey?: string; reportUrl: string;
  /** Allowed browser origins (comma-separated in WEB_ORIGIN). */ webOrigins: string[];
  /** Set TRUST_PROXY=true behind Railway/Render/etc. so rate limits see the client IP, not the proxy's. */ trustProxy: boolean;
  sessionSecret: string; spotifyClientId?: string; spotifyRedirectUri?: string;
}
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return {
    port: Number(env.PORT ?? 8787), webOrigin: env.WEB_ORIGIN ?? 'http://localhost:5173', webOrigins: (env.WEB_ORIGIN ?? 'http://localhost:5173,http://127.0.0.1:5173').split(',').map((x) => x.trim()).filter(Boolean), dbPath: env.DATABASE_PATH ?? './freq.db',
    offlineDemo: env.OFFLINE_DEMO === 'true', jamendoClientId: env.JAMENDO_CLIENT_ID || undefined,
    audiusEnabled: env.AUDIUS_ENABLED !== 'false', mbContact: env.MB_CONTACT || 'set-MB_CONTACT-in-env',
    musixmatchKey: env.MUSIXMATCH_API_KEY || undefined, spotifyClientId: env.SPOTIFY_CLIENT_ID || undefined,
    spotifyRedirectUri: env.SPOTIFY_REDIRECT_URI || 'http://127.0.0.1:5173/spotify/callback',
    // Without SESSION_SECRET the Spotify refresh tokens can't be decrypted after a restart (users just reconnect); production should set it.
    trustProxy: env.TRUST_PROXY === 'true',
    sessionSecret: env.SESSION_SECRET || randomBytes(32).toString('hex'), reportUrl: env.REPORT_URL || '/report',
  };
}

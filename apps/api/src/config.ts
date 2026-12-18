export interface Config {
  offlineDemo: boolean;
  jamendoClientId?: string; audiusEnabled: boolean; mbContact: string; musixmatchKey?: string; reportUrl: string;
  /** Encrypts stored Spotify refresh tokens. Required for Spotify; there is deliberately no random fallback (isolates would disagree). */
  /** Per-provider metadata cache overrides, in minutes (CACHE_TTL_MIN_JAMENDO, CACHE_STALE_MIN_JAMENDO). Ignored for providers whose policy forbids caching. */
  cache: Partial<Record<'jamendo', { ttlMin?: number; staleMin?: number }>>;
  sessionSecret?: string; spotifyClientId?: string; /** SPOTIFY_CONTENT=false switches Spotify's catalog, playback and library hydration off while keeping Spotify sign-in (identity) working. */ spotifyContent: boolean; spotifyRedirectUri: string;
}
const minutes = (v?: string) => { const n = Number(v); return v && Number.isFinite(n) && n >= 0 && n <= 24 * 60 ? n : undefined; };
/** `env` = Worker/Pages bindings (strings only). */
export function loadConfig(env: Record<string, unknown> = {}): Config {
  const s = (k: string) => (typeof env[k] === 'string' && env[k] ? (env[k] as string) : undefined);
  return {
    offlineDemo: s('OFFLINE_DEMO') === 'true', jamendoClientId: s('JAMENDO_CLIENT_ID'), audiusEnabled: s('AUDIUS_ENABLED') === 'true',
    mbContact: s('MB_CONTACT') ?? 'https://freq-2h2.pages.dev', musixmatchKey: s('MUSIXMATCH_API_KEY'), reportUrl: s('REPORT_URL') ?? '/report',
    cache: { jamendo: { ttlMin: minutes(s('CACHE_TTL_MIN_JAMENDO')), staleMin: minutes(s('CACHE_STALE_MIN_JAMENDO')) } },
    spotifyContent: s('SPOTIFY_CONTENT') !== 'false',
    sessionSecret: s('SESSION_SECRET'), spotifyClientId: s('SPOTIFY_CLIENT_ID'), spotifyRedirectUri: s('SPOTIFY_REDIRECT_URI') ?? 'http://127.0.0.1:5173/spotify/callback',
  };
}

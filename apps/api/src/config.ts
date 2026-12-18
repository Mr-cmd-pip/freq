export interface Config {
  offlineDemo: boolean;
  jamendoClientId?: string; audiusEnabled: boolean; mbContact: string; musixmatchKey?: string; reportUrl: string;
  /** Encrypts stored Spotify refresh tokens. Required for Spotify; there is deliberately no random fallback (isolates would disagree). */
  sessionSecret?: string; spotifyClientId?: string; spotifyRedirectUri: string;
}
/** `env` = Worker/Pages bindings (strings only). */
export function loadConfig(env: Record<string, unknown> = {}): Config {
  const s = (k: string) => (typeof env[k] === 'string' && env[k] ? (env[k] as string) : undefined);
  return {
    offlineDemo: s('OFFLINE_DEMO') === 'true', jamendoClientId: s('JAMENDO_CLIENT_ID'), audiusEnabled: s('AUDIUS_ENABLED') === 'true',
    mbContact: s('MB_CONTACT') ?? 'https://freq-2h2.pages.dev', musixmatchKey: s('MUSIXMATCH_API_KEY'), reportUrl: s('REPORT_URL') ?? '/report',
    sessionSecret: s('SESSION_SECRET'), spotifyClientId: s('SPOTIFY_CLIENT_ID'), spotifyRedirectUri: s('SPOTIFY_REDIRECT_URI') ?? 'http://127.0.0.1:5173/spotify/callback',
  };
}

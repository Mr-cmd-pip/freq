/** Authorization Code + PKCE, browser half. The server does the token exchange (it needs no secret) and never sends tokens back except short-lived SDK ones. */
// Only what's used: streaming + user-read-email/private are what the Web Playback SDK itself requires; library/playlist read for the Library page; modify-playback-state for PUT /me/player/play.
const SCOPES = 'streaming user-read-email user-read-private user-library-read playlist-read-private user-modify-playback-state';
const b64url = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = (n: number) => b64url(crypto.getRandomValues(new Uint8Array(n)));

export async function startSpotifyLogin(cfg: { clientId: string; redirectUri: string }) {
  const verifier = random(64), state = random(16);
  sessionStorage.setItem('freq-pkce', JSON.stringify({ verifier, state }));
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const q = new URLSearchParams({ client_id: cfg.clientId, response_type: 'code', redirect_uri: cfg.redirectUri, scope: SCOPES, state, code_challenge_method: 'S256', code_challenge: challenge });
  location.assign(`https://accounts.spotify.com/authorize?${q}`);
}

/** Returns the stored verifier only if `state` matches (CSRF check), and consumes it. */
export function takePkce(state: string | null): string | null {
  const raw = sessionStorage.getItem('freq-pkce'); sessionStorage.removeItem('freq-pkce');
  if (!raw || !state) return null;
  const p = JSON.parse(raw) as { verifier: string; state: string };
  return p.state === state ? p.verifier : null;
}

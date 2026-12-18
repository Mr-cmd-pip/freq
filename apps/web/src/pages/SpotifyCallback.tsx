import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useSession } from '../session';
import { takePkce } from '../spotifyLogin';

export default function SpotifyCallback() {
  const nav = useNavigate(), setSession = useSession((s) => s.setSession), redirectUri = useSession((s) => s.spotify?.redirectUri), ready = useSession((s) => s.ready);
  const [err, setErr] = useState<string | null>(null), ran = useRef(false);
  useEffect(() => {
    if (!ready || ran.current) return;
    ran.current = true; // the code is single-use: never run the exchange twice (StrictMode)
    const q = new URLSearchParams(location.search), denied = q.get('error');
    const verifier = takePkce(q.get('state')), code = q.get('code');
    void (async () => { // resolves to an error message, or null once signed in
      if (denied) return denied === 'access_denied' ? 'You cancelled the Spotify login.' : `Spotify returned an error: ${denied}`;
      if (!verifier || !code || !redirectUri) return 'This login link is invalid or expired. Try connecting again.';
      try { const r = await api.spotifyLogin(code, verifier, redirectUri); setSession(r.token, r.user); nav('/library', { replace: true }); return null; } catch (e) { return (e as Error).message; }
    })().then((m) => { if (m) setErr(m); });
  }, [ready, redirectUri, nav, setSession]);
  return err
    ? <div role="alert" className="mx-auto max-w-sm py-10"><p className="mb-4 text-red-200">{err}</p><Link className="text-accent-ink underline" to="/library">Back to your library</Link></div>
    : <p role="status" className="py-10 text-center text-dim">Connecting Spotify…</p>;
}

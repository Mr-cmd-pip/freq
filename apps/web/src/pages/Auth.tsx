import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useSession } from '../session';
import { Logo, SUBTAGLINE, TAGLINE } from '../components/Logo';
import { SpotifyIcon } from '../components/ui';
import { startSpotifyLogin } from '../spotifyLogin';

/** Accounts are Spotify accounts (no passwords stored anywhere). Offline-demo servers also offer a throwaway demo listener. */
export default function AuthPage() {
  const nav = useNavigate(), { user, spotify, demo, ready, setSession } = useSession();
  const [name, setName] = useState(''), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false);
  if (user) return <Navigate to="/library" replace />;
  return (
    <div className="mx-auto max-w-sm py-8">
      <div className="mb-8"><Logo className="mb-3 md:hidden" /><p className="text-dim">{TAGLINE} {SUBTAGLINE}</p></div>
      <h1 className="mb-6 text-3xl font-semibold tracking-tight">Sign in</h1>
      {err && <p role="alert" className="mb-4 rounded-lg border border-red-400/40 bg-red-500/10 px-3 py-2 text-sm text-red-200">{err}</p>}
      {spotify && <>
        <button onClick={() => void startSpotifyLogin(spotify)} className="flex w-full items-center justify-center gap-2 rounded-full bg-raised py-2 font-semibold hover:bg-line"><SpotifyIcon decorative /><span>Continue with Spotify</span></button>
        <p className="mt-2 text-xs text-dim">Freq has no passwords: you sign in with Spotify (Authorization Code with PKCE). Your library lives in Freq; playing full tracks needs Spotify Premium.</p>
      </>}
      {demo && <form className="mt-8 space-y-3" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setErr(null);
        try { const r = await api.demoLogin(name); setSession(r.token, r.user); nav('/library'); } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
      }}>
        <h2 className="font-semibold">Try the demo</h2>
        <label className="block text-sm">Display name (optional)<input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="nickname" className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2" /></label>
        <button disabled={busy} className="w-full rounded-full border border-field py-2 hover:bg-raised disabled:opacity-50">{busy ? '…' : 'Start as a demo listener'}</button>
        <p className="text-xs text-dim">Demo mode only: this server is running the offline demo catalog.</p>
      </form>}
      {ready && !spotify && !demo && <p className="rounded-lg border border-line bg-surface px-4 py-3 text-sm text-dim">Sign-in isn’t available: this server has no Spotify app configured (SPOTIFY_CLIENT_ID and SESSION_SECRET).</p>}
    </div>
  );
}

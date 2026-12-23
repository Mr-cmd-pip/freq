import { useState } from 'react';
import { Library, Mic, Music } from 'lucide-react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useSession } from '../session';
import { Logo } from '../components/Logo';
import { SpotifyIcon } from '../components/ui';
import { startSpotifyLogin } from '../spotifyLogin';

/** Accounts are Spotify accounts (no passwords stored anywhere). Offline-demo servers also offer a throwaway demo listener. */
export default function AuthPage() {
  const nav = useNavigate(), { user, spotify, demo, ready, setSession } = useSession();
  const [name, setName] = useState(''), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false);
  if (user) return <Navigate to="/library" replace />;
  return (
    <div className="mx-auto grid max-w-4xl gap-8 py-6 md:grid-cols-[1.1fr_1fr] md:gap-12 md:py-12">
      <section aria-label="About Freq" className="flex flex-col justify-center">
        <Logo className="mb-6" />
        <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">Feel every frequency.</h1>
        <p className="mt-2 text-lg text-dim">Music, in perfect sync.</p>
        <ul className="mt-8 space-y-4">
          {([[Library, 'Keep your library', 'Likes, saved albums, playlists and play history are stored in your Freq account.'], [Mic, 'Lyrics that follow the song', 'Synced and word-by-word lyrics, with the source and timing quality shown.'], [Music, 'Free music needs no account', 'Search and play full-length Creative Commons tracks, or your own files, as a guest.']] as const).map(([I, t, d]) => (
            <li key={t} className="flex gap-3"><I size={20} strokeWidth={1.75} aria-hidden className="mt-0.5 shrink-0 text-accent-ink" /><div><p className="font-medium">{t}</p><p className="text-sm text-dim">{d}</p></div></li>
          ))}
        </ul>
      </section>
      <section aria-label="Sign in" className="self-center rounded-2xl border border-line bg-surface p-6 md:p-8">
        <h2 className="mb-1 text-xl font-semibold">Sign in</h2>
        <p className="mb-5 text-sm text-dim">Freq has no passwords. You sign in with Spotify; nothing is posted to your account.</p>
      {err && <p role="alert" className="mb-4 rounded-lg border border-red-400/40 bg-red-500/10 px-3 py-2 text-sm text-red-200">{err}</p>}
      {spotify && <>
        <button data-theme="dark" onClick={() => void startSpotifyLogin(spotify)} className="text-ink flex w-full items-center justify-center gap-2 rounded-lg bg-raised py-2 font-semibold hover:opacity-90"><SpotifyIcon decorative /><span>Continue with Spotify</span></button>
        <p className="mt-3 text-xs text-dim">Your Freq library works with any Spotify account. Playing Spotify’s own tracks inside Freq needs Spotify Premium; Creative Commons tracks never do.</p>
      </>}
      {demo && <form className="mt-8 space-y-3" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setErr(null);
        try { const r = await api.demoLogin(name); setSession(r.token, r.user); nav('/library'); } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
      }}>
        <h2 className="font-semibold">Try the demo</h2>
        <label className="block text-sm">Display name (optional)<input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="nickname" className="mt-1 w-full rounded-lg border border-field bg-surface px-3 py-2" /></label>
        <button disabled={busy} className="w-full rounded-lg border border-field py-2 hover:bg-raised disabled:opacity-50">{busy ? '…' : 'Start as a demo listener'}</button>
        <p className="text-xs text-dim">Demo mode only: this server is running the offline demo catalog.</p>
      </form>}
      <Link to="/" className="mt-6 block text-center text-sm text-dim underline hover:text-ink">Continue as a guest</Link>
      {ready && !spotify && !demo && <p className="rounded-lg border border-line bg-surface px-4 py-3 text-sm text-dim">Sign-in isn’t available: this server has no Spotify app configured (SPOTIFY_CLIENT_ID and SESSION_SECRET).</p>}
      </section>
    </div>
  );
}

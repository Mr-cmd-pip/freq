import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useSession } from '../session';
import { startSpotifyLogin } from '../spotifyLogin';

export default function AuthPage() {
  const nav = useNavigate(), user = useSession((s) => s.user), setSession = useSession((s) => s.setSession), spotify = useSession((s) => s.spotify);
  const [mode, setMode] = useState<'login' | 'register'>('login'), [email, setEmail] = useState(''), [password, setPassword] = useState(''), [name, setName] = useState('');
  const [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false);
  if (user) return <Navigate to="/library" replace />;
  const field = 'w-full rounded-lg border border-line bg-surface px-3 py-2';
  return (
    <div className="mx-auto max-w-sm py-8">
      <h1 className="mb-6 text-3xl font-bold tracking-tight">{mode === 'login' ? 'Sign in' : 'Create account'}</h1>
      {err && <p role="alert" className="mb-4 rounded-lg border border-red-400/40 bg-red-500/10 px-3 py-2 text-sm text-red-200">{err}</p>}
      <form className="space-y-3" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setErr(null);
        try { const r = mode === 'login' ? await api.login(email, password) : await api.register(email, password, name || undefined); setSession(r.token, r.user); nav('/library'); }
        catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
      }}>
        {mode === 'register' && <label className="block text-sm">Display name (optional)<input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="nickname" className={`${field} mt-1`} /></label>}
        <label className="block text-sm">Email<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" className={`${field} mt-1`} /></label>
        <label className="block text-sm">Password<input type="password" required minLength={mode === 'register' ? 8 : 1} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} className={`${field} mt-1`} />
          {mode === 'register' && <span className="mt-1 block text-xs text-dim">At least 8 characters.</span>}</label>
        <button disabled={busy} className="w-full rounded-full bg-accent py-2 font-semibold text-bg disabled:opacity-50">{busy ? '…' : mode === 'login' ? 'Sign in' : 'Create account'}</button>
      </form>
      <button onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setErr(null); }} className="mt-3 text-sm text-dim underline hover:text-ink">{mode === 'login' ? 'New here? Create an account' : 'Have an account? Sign in'}</button>
      {spotify && <>
        <div className="my-6 flex items-center gap-3 text-xs text-dim"><hr className="flex-1 border-line" />or<hr className="flex-1 border-line" /></div>
        <button onClick={() => void startSpotifyLogin(spotify)} className="w-full rounded-full border border-line py-2 hover:bg-raised">Continue with Spotify</button>
        <p className="mt-2 text-xs text-dim">Spotify login uses Authorization Code with PKCE. Full playback needs Spotify Premium.</p>
      </>}
    </div>
  );
}

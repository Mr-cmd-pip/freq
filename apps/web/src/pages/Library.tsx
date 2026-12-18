import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { api, type SpotifyLibrary } from '../api';
import { AlbumCard } from '../components/AlbumCard';
import { TrackList } from '../components/TrackList';
import { ErrorBanner, Spinner } from '../components/ui';
import { useLibrary } from '../library';
import { usePlayer } from '../player/store';
import { useSession } from '../session';
import { startSpotifyLogin } from '../spotifyLogin';

const H = ({ children }: { children: React.ReactNode }) => <h2 className="mb-2 mt-10 text-xl font-semibold">{children}</h2>;

function SpotifySection() {
  const user = useSession((s) => s.user)!, cfg = useSession((s) => s.spotify), premiumDenied = useSession((s) => s.premiumDenied);
  const [lib, setLib] = useState<SpotifyLibrary | null>(null), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const load = async () => { setBusy(true); setErr(null); try { setLib(await api.spotifyLibrary()); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } };
  if (!cfg) return <section aria-label="Spotify"><H>Spotify</H><p className="text-sm text-dim">Spotify isn’t configured on this server (set SPOTIFY_CLIENT_ID).</p></section>;
  if (!user.spotifyLinked) return (
    <section aria-label="Spotify"><H>Spotify</H>
      <p className="mb-3 text-sm text-dim">Connect Spotify to search its catalog, browse your saved music and play full tracks (Premium required).</p>
      <button onClick={() => void startSpotifyLogin(cfg)} className="rounded-full border border-line px-5 py-2 hover:bg-raised">Connect Spotify</button></section>
  );
  return (
    <section aria-label="Spotify"><H>Spotify</H>
      {premiumDenied && <ErrorBanner message="Spotify says this account isn’t Premium, so full playback isn’t available. Browsing still works." />}
      <div className="mb-3 flex gap-2">
        <button onClick={() => void load()} disabled={busy} className="rounded-full bg-raised px-5 py-2 disabled:opacity-50">{busy ? 'Loading…' : lib ? 'Refresh' : 'Load my Spotify library'}</button>
        {user.email && <button onClick={async () => { try { await api.spotifyDisconnect(); location.reload(); } catch (e) { setErr((e as Error).message); } }} className="rounded-full px-4 py-2 text-dim hover:text-ink">Disconnect</button>}
      </div>
      <ErrorBanner message={err ?? undefined} errors={lib?.errors} />
      {lib && <>
        {!!lib.tracks.length && <><h3 className="mb-1 font-medium">Saved tracks</h3><TrackList tracks={lib.tracks} /></>}
        {!!lib.albums.length && <><h3 className="mb-1 mt-6 font-medium">Saved albums</h3><div className="-mx-2 flex gap-2 overflow-x-auto">{lib.albums.map((a) => <AlbumCard key={a.id} a={a} />)}</div></>}
        {!!lib.playlists.length && <><h3 className="mb-1 mt-6 font-medium">Playlists</h3><ul className="space-y-1">{lib.playlists.map((p) => <li key={p.id}><Link className="text-accent hover:underline" to={`/playlist/${p.id}`}>{p.title}</Link>{p.trackCount != null && <span className="text-sm text-dim"> · {p.trackCount}</span>}</li>)}</ul>
          <p className="mt-1 text-xs text-dim">Spotify-made editorial playlists can’t be opened through the API.</p></>}
        {!lib.tracks.length && !lib.albums.length && !lib.playlists.length && !lib.errors.length && <p className="text-dim">Nothing saved on Spotify yet.</p>}
      </>}
    </section>
  );
}

export default function Library() {
  const nav = useNavigate(), { ready, user } = useSession(), logout = useSession((s) => s.logout);
  const lib = useLibrary(), play = usePlayer((s) => s.playTracks);
  const [name, setName] = useState('');
  if (!ready) return <Spinner />;
  if (!user) return <Navigate to="/login" replace />;
  if (!lib.loaded) return <Spinner />;
  return (
    <div>
      <header className="mb-2 flex flex-wrap items-center justify-between gap-2"><h1 className="text-3xl font-bold tracking-tight">Your library</h1>
        <p className="text-sm text-dim">{user.displayName}{user.email ? ` · ${user.email}` : ''} <button onClick={async () => { await logout(); nav('/'); }} className="ml-2 underline hover:text-ink">Sign out</button></p></header>

      <H>Playlists</H>
      <form className="mb-3 flex max-w-sm gap-2" onSubmit={async (e) => { e.preventDefault(); if (!name.trim()) return; const p = await lib.createPlaylist(name); if (p) { setName(''); nav(`/me/playlist/${p.id}`); } }}>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} placeholder="New playlist name" aria-label="New playlist name" className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 py-2" />
        <button disabled={!name.trim()} className="rounded-lg bg-accent px-4 font-semibold text-bg disabled:opacity-40">Create</button>
      </form>
      <ul aria-label="Your playlists" className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {lib.playlists.map((p) => <li key={p.id}><Link to={`/me/playlist/${p.id}`} className="block rounded-lg border border-line bg-surface px-4 py-3 hover:bg-raised"><span className="block truncate font-medium">{p.name}</span><span className="text-sm text-dim">{p.trackCount} {p.trackCount === 1 ? 'track' : 'tracks'}</span></Link></li>)}
      </ul>
      {!lib.playlists.length && <p className="text-sm text-dim">No playlists yet.</p>}

      <H>Liked songs</H>
      {lib.likes.length ? <><button onClick={() => play(lib.likes, 0)} className="mb-2 rounded-full bg-accent px-5 py-1.5 font-semibold text-bg">Play all</button><TrackList tracks={lib.likes} /></> : <p className="text-sm text-dim">Tap ♡ on any track to save it here.</p>}

      <H>Saved albums</H>
      {lib.albums.length ? <div className="-mx-2 flex gap-2 overflow-x-auto">{lib.albums.map((a) => <AlbumCard key={a.id} a={a} />)}</div> : <p className="text-sm text-dim">Use “Save album” on an album page.</p>}

      <H>Recently played</H>
      {lib.history.length ? <TrackList tracks={lib.history} /> : <p className="text-sm text-dim">Tracks you play will show up here.</p>}

      <SpotifySection />
    </div>
  );
}

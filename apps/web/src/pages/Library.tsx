import { LayoutGrid, List, Play, Search as SearchIcon, X } from 'lucide-react';
import { Empty } from '../components/EmptyState';
import { PageHeader } from '../components/PageHeader';
import { useLibView } from '../shellStore';
import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { api, type SpotifyLibrary } from '../api';
import { AlbumCard, PlaylistCard } from '../components/cards';
import { TrackList } from '../components/TrackList';
import { ErrorBanner, Spinner, SpotifyLogo } from '../components/ui';
import { useLibrary } from '../library';
import { usePlayer } from '../player/store';
import { useSession } from '../session';
import { startSpotifyLogin } from '../spotifyLogin';

const H = ({ children, id }: { children: React.ReactNode; id?: string }) => <h2 id={id} className="mb-2 mt-10 scroll-mt-16 text-xl font-semibold">{children}</h2>;

function SpotifySection() {
  const user = useSession((s) => s.user)!, cfg = useSession((s) => s.spotify), premiumDenied = useSession((s) => s.premiumDenied);
  const [lib, setLib] = useState<SpotifyLibrary | null>(null), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const load = async () => { setBusy(true); setErr(null); try { setLib(await api.spotifyLibrary()); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } };
  if (!cfg) return <section aria-label="Spotify"><H><SpotifyLogo height={26} /></H><p className="text-sm text-dim">Spotify isn’t configured on this server (set SPOTIFY_CLIENT_ID).</p></section>;
  if (!user.spotifyLinked) return (
    <section aria-label="Spotify"><H><SpotifyLogo height={26} /></H>
      <p className="mb-3 text-sm text-dim">Connect Spotify to search its catalog, browse your saved music and play full tracks (Premium required).</p>
      <button onClick={() => void startSpotifyLogin(cfg)} className="rounded-full border border-field px-5 py-2 hover:bg-raised">Connect Spotify</button></section>
  );
  return (
    <section aria-label="Spotify"><H><SpotifyLogo height={26} /></H>
      {premiumDenied && <ErrorBanner message="Spotify says this account isn’t Premium, so full playback isn’t available. Browsing still works." />}
      <div className="mb-3 flex gap-2">
        <button onClick={() => void load()} disabled={busy} className="rounded-full bg-raised px-5 py-2 disabled:opacity-50">{busy ? 'Loading…' : lib ? 'Refresh' : 'Load my Spotify library'}</button>
      </div>
      <ErrorBanner message={err ?? undefined} errors={lib?.errors} />
      {lib && <>
        {!!lib.tracks.length && <><h3 className="mb-1 font-medium">Saved tracks</h3><TrackList tracks={lib.tracks} /></>}
        {!!lib.albums.length && <><h3 className="mb-1 mt-6 font-medium">Saved albums</h3><div className="-mx-2 flex gap-2 overflow-x-auto">{lib.albums.map((a) => <AlbumCard key={a.id} a={a} />)}</div></>}
        {!!lib.playlists.length && <><h3 className="mb-1 mt-6 font-medium">Playlists</h3><ul className="space-y-1">{lib.playlists.map((p) => <li key={p.id}><Link className="text-accent-ink hover:underline" to={`/playlist/${p.id}`}>{p.title}</Link>{p.trackCount != null && <span className="text-sm text-dim"> · {p.trackCount}</span>}</li>)}</ul>
          <p className="mt-1 text-xs text-dim">Spotify-made editorial playlists can’t be opened through the API.</p></>}
        {!lib.tracks.length && !lib.albums.length && !lib.playlists.length && !lib.errors.length && <p className="text-dim">Nothing saved on Spotify yet.</p>}
      </>}
    </section>
  );
}

type Sort = 'recent' | 'az';
const GRID = 'grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5';
const has = (q: string, ...s: Array<string | undefined>) => s.some((x) => x?.toLowerCase().includes(q));
const by = <T,>(rows: T[], sort: Sort, key: (r: T) => string) => (sort === 'az' ? [...rows].sort((a, b) => key(a).localeCompare(key(b), undefined, { sensitivity: 'base' })) : rows);

export default function Library() {
  const nav = useNavigate(), { ready, user } = useSession();
  const lib = useLibrary(), play = usePlayer((s) => s.playTracks), { view, set: setView } = useLibView();
  const [name, setName] = useState(''), [q, setQ] = useState(''), [sort, setSort] = useState<Sort>('recent'), hash = useLocation().hash, loaded = useLibrary((s) => s.loaded);
  useEffect(() => { if (hash && loaded) document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' }); }, [hash, loaded]);
  const needle = q.trim().toLowerCase();
  const playlists = useMemo(() => by(lib.playlists.filter((p) => !needle || has(needle, p.name)), sort, (p) => p.name), [lib.playlists, needle, sort]);
  const albums = useMemo(() => by(lib.albums.filter((a) => !needle || has(needle, a.title, a.artists.map((x) => x.name).join(' '))), sort, (a) => a.title), [lib.albums, needle, sort]);
  const likes = useMemo(() => by(lib.likes.filter((t) => !needle || has(needle, t.title, t.album?.title, t.artists.map((x) => x.name).join(' '))), sort, (t) => t.title), [lib.likes, needle, sort]);
  const recent = useMemo(() => lib.history.filter((t) => !needle || has(needle, t.title, t.artists.map((x) => x.name).join(' '))), [lib.history, needle]);
  if (!ready) return <Spinner />;
  if (!user) return <Navigate to="/login" replace />;
  if (!lib.loaded) return <Spinner />;
  const total = lib.playlists.length + lib.albums.length + lib.likes.length + lib.history.length;
  const shown = playlists.length + albums.length + likes.length + recent.length;
  const none = (what: string, empty: string) => (needle ? <Empty>No {what} match “{q.trim()}”.</Empty> : <Empty>{empty}</Empty>);
  return (
    <div>
      <PageHeader eyebrow="Your music" title="Your Library" subtitle={`${lib.likes.length} liked · ${lib.playlists.length} playlists · ${lib.albums.length} albums`} />

      <div role="search" aria-label="Library filter and layout" className="sticky top-14 z-10 -mx-4 mb-2 flex flex-wrap items-center gap-2 bg-bg px-4 py-2 md:-mx-8 md:px-8">
        <label className="relative min-w-0 flex-1 basis-56 sm:max-w-sm">
          <SearchIcon size={16} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-dim" />
          <input value={q} onChange={(e) => setQ(e.target.value)} type="search" placeholder="Filter your library" aria-label="Filter your library" className="h-9 w-full rounded-lg border border-field bg-transparent pl-9 pr-8 text-sm" />
          {q && <button type="button" onClick={() => setQ('')} aria-label="Clear filter" className="absolute right-1 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-full text-dim hover:text-ink"><X size={14} aria-hidden /></button>}
        </label>
        <label className="flex items-center gap-2 text-sm text-dim">Sort
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="h-9 rounded-lg border border-field bg-bg px-2 text-ink"><option value="recent">Recently added</option><option value="az">A–Z</option></select>
        </label>
        <div role="group" aria-label="Layout" className="ml-auto flex rounded-lg border border-field p-0.5">
          {([['grid', LayoutGrid, 'Grid view'], ['list', List, 'List view']] as const).map(([v, I, label]) => (
            <button key={v} onClick={() => setView(v)} aria-pressed={view === v} aria-label={label} className={`grid size-8 place-items-center rounded-md ${view === v ? 'bg-raised text-ink' : 'text-dim hover:text-ink'}`}><I size={16} aria-hidden /></button>
          ))}
        </div>
        <p role="status" className="sr-only">{needle ? `${shown} of ${total} items match` : ''}</p>
      </div>

      <H id="new">Playlists</H>
      <form className="mb-4 flex max-w-sm gap-2" onSubmit={async (e) => { e.preventDefault(); if (!name.trim()) return; const p = await lib.createPlaylist(name); if (p) { setName(''); nav(`/me/playlist/${p.id}`); } }}>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} placeholder="New playlist name" aria-label="New playlist name" className="min-w-0 flex-1 rounded-lg border border-field bg-transparent px-3 py-2" />
        <button disabled={!name.trim()} className="rounded-lg bg-accent px-4 font-semibold text-on-accent disabled:bg-raised disabled:text-dim">Create</button>
      </form>
      {playlists.length > 0 && (view === 'grid'
        ? <ul aria-label="Your playlists" className={GRID}>{playlists.map((p) => <li key={p.id}><PlaylistCard id={p.id} name={p.name} count={p.trackCount} className="w-full" /></li>)}</ul>
        : <ul aria-label="Your playlists" className="divide-y divide-line/50">{playlists.map((p) => <li key={p.id}><Link to={`/me/playlist/${p.id}`} className="flex items-center justify-between gap-3 rounded-lg px-2 py-3 hover:bg-hover"><span className="truncate font-medium">{p.name}</span><span className="shrink-0 text-sm text-dim">{p.trackCount} {p.trackCount === 1 ? 'song' : 'songs'}</span></Link></li>)}</ul>)}
      {!playlists.length && none('playlists', 'No playlists yet.')}

      <H id="liked">Liked songs</H>
      {likes.length ? <><button onClick={() => play(likes, 0)} className="mb-2 inline-flex items-center gap-2 rounded-full bg-accent px-5 py-1.5 font-semibold text-on-accent"><Play size={14} aria-hidden fill="currentColor" />Play all</button><TrackList tracks={likes} /></> : none('liked songs', 'Tap the heart on any track to keep it here.')}

      <H>Saved albums</H>
      {albums.length
        ? view === 'grid'
          ? <ul className={GRID}>{albums.map((a) => <li key={a.id}><AlbumCard a={a} className="w-full" /></li>)}</ul>
          : <ul className="divide-y divide-line/50">{albums.map((a) => <li key={a.id}><Link to={`/album/${a.id}`} className="flex items-center justify-between gap-3 rounded-lg px-2 py-3 hover:bg-hover"><span className="truncate font-medium">{a.title}</span><span className="truncate text-sm text-dim">{a.artists.map((x) => x.name).join(', ')}</span></Link></li>)}</ul>
        : none('albums', 'Use “Save album” on an album page.')}

      <H id="recent">Recently played</H>
      {recent.length ? <TrackList tracks={recent} /> : none('recent tracks', 'Tracks you play will show up here.')}

      <SpotifySection />
    </div>
  );
}

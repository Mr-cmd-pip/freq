import type { Track } from '@freq/shared';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api';
import { AlbumCard } from '../components/cards';
import { SaveAlbumButton } from '../components/LibraryControls';
import { TrackList } from '../components/TrackList';
import { PageHeader } from '../components/PageHeader';
import { Play, Shuffle } from 'lucide-react';
import { ShareButton } from '../components/ShareButton';
import { Shelf } from '../components/cards';
import { useArtworkColors } from '../components/ArtBackdrop';
import { ErrorState } from '../components/EmptyState';
import { PageSkeleton } from '../components/Skeleton';
import { Art, ArtistLinks, SpotifyIcon } from '../components/ui';
import { useAsync } from '../hooks';
import { usePlayer } from '../player/store';

function Header({ art, title, eyebrow, sub, tracks, round, extra }: { art?: string; title: string; eyebrow: string; sub: React.ReactNode; tracks: Track[]; round?: boolean; extra?: React.ReactNode }) {
  const play = usePlayer((s) => s.playTracks), [c1, c2] = useArtworkColors(art, title);
  const shuffle = () => {
    const ok = tracks.map((t, i) => (t.playback.kind === 'none' ? -1 : i)).filter((i) => i >= 0), p = usePlayer.getState();
    if (!ok.length) return;
    if (!p.shuffle) p.toggleShuffle();
    p.playTracks(tracks, ok[Math.floor(Math.random() * ok.length)]);
  };
  return (
    <>
      <div aria-hidden className="pointer-events-none absolute -inset-x-4 -top-14 -z-10 h-[26rem] md:-inset-x-8" style={{ background: `radial-gradient(ellipse 80% 100% at 20% 0%, color-mix(in srgb, ${c1} 32%, transparent), transparent 70%), radial-gradient(ellipse 60% 80% at 90% 0%, color-mix(in srgb, ${c2} 20%, transparent), transparent 70%)` }} />
      <header className="mb-8 flex flex-col items-start gap-6 sm:flex-row sm:items-end">
        <Art url={art} size={224} className={`shadow-2xl shadow-black/40 ${round ? '!rounded-full' : '!rounded-xl'}`} />
        <div className="min-w-0">
          <p className="mb-2 font-mono text-[11px] uppercase tracking-[0.18em] text-dim">{eyebrow}</p>
          <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">{title}</h1>
          <p className="mt-2 text-dim">{sub}</p>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button disabled={!tracks.length} onClick={(e) => { if (e.detail > 0) e.currentTarget.blur(); play(tracks, 0); }} className="inline-flex h-11 items-center gap-2 rounded-lg bg-accent px-6 font-semibold text-on-accent disabled:opacity-40"><Play size={16} fill="currentColor" aria-hidden />Play</button>
            <button disabled={!tracks.length} onClick={shuffle} className="inline-flex h-11 items-center gap-2 rounded-lg border border-field px-4 hover:bg-raised disabled:opacity-40"><Shuffle size={16} aria-hidden />Shuffle</button>
            {extra}
            <ShareButton title={title} />
          </div>
        </div>
      </header>
    </>
  );
}
const stats = (tracks: Track[]) => { const min = Math.max(1, Math.round(tracks.reduce((n, t) => n + t.durationMs, 0) / 60000)); return `${tracks.length} song${tracks.length === 1 ? '' : 's'}, ${min} min`; };
const Attrib = ({ a }: { a: { label: string; url?: string; license?: string } }) => <p className="mt-8 flex items-center gap-2 text-xs text-dim">{a.label === 'Spotify' && <SpotifyIcon />}Metadata from {a.url ? <a className="underline" href={a.url}>{a.label}</a> : a.label}{a.license ? ` · ${a.license}` : ''}</p>;

const fmtDate = (d: string) => { const t = new Date(d); return Number.isNaN(+t) ? d : new Intl.DateTimeFormat(undefined, { dateStyle: 'long' }).format(t); };

/** Other releases by the same artist. Skipped for Spotify (per-user, uncached, quota-limited) and when nothing else exists. */
function MoreFrom({ artistId, name, exclude }: { artistId?: string; name?: string; exclude: string }) {
  const skip = !artistId || artistId.startsWith('spotify:');
  const { data } = useAsync(() => (skip ? Promise.resolve(null) : api.artist(artistId)), `more:${artistId ?? ''}`);
  const others = data?.albums.filter((a) => a.id !== exclude) ?? [];
  return others.length ? <div className="mt-10"><Shelf title={`More from ${name}`}>{others.map((a) => <AlbumCard key={a.id} a={a} />)}</Shelf></div> : null;
}

export function AlbumPage() {
  const { id = '' } = useParams();
  const { data, error, loading, retry } = useAsync(() => api.album(id), `album:${id}`);
  if (loading) return <PageSkeleton label="Loading" hero />;
  if (!data) return <ErrorState title={error && /not found/i.test(error) ? 'Not found' : 'Couldn’t load this page'} message={error} onRetry={retry} />;
  return <div className="relative isolate"><Header eyebrow="Album" art={data.artworkUrl} title={data.title} tracks={data.tracks} extra={<SaveAlbumButton album={{ ...data, tracks: undefined } as never} />} sub={<><ArtistLinks track={data} />{data.releaseDate ? ` · ${data.releaseDate.slice(0, 4)}` : ''} · {stats(data.tracks)}</>} /><TrackList tracks={data.tracks} showArt={false} context="album" />{data.releaseDate && <p className="mt-4 font-mono text-xs text-dim">Released {fmtDate(data.releaseDate)}</p>}<MoreFrom artistId={data.artists[0]?.id} name={data.artists[0]?.name} exclude={data.id} /><Attrib a={data.attribution} /></div>;
}
export function ArtistPage() {
  const { id = '' } = useParams();
  const { data, error, loading, retry } = useAsync(() => api.artist(id), `artist:${id}`);
  if (loading) return <PageSkeleton label="Loading" hero />;
  if (!data) return <ErrorState title={error && /not found/i.test(error) ? 'Not found' : 'Couldn’t load this page'} message={error} onRetry={retry} />;
  return (
    <div className="relative isolate"><Header round eyebrow="Artist" art={data.imageUrl ?? data.topTracks[0]?.artworkUrl} title={data.name} tracks={data.topTracks} sub={data.topTracks.length ? stats(data.topTracks) + ' in popular tracks' : 'No tracks'} />
      <h2 className="mb-2 text-xl font-semibold tracking-tight">Popular</h2><TrackList tracks={data.topTracks} />
      {!!data.albums.length && <section aria-label="Albums and singles" className="mt-10"><h2 className="mb-3 text-xl font-semibold tracking-tight">Albums and singles</h2><div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">{data.albums.map((a) => <AlbumCard key={a.id} a={a} className="w-full" />)}</div></section>}
      <Attrib a={data.attribution} /></div>
  );
}
export function PlaylistPage() {
  const { id = '' } = useParams();
  const { data, error, loading, retry } = useAsync(() => api.playlist(id), `pl:${id}`);
  if (loading) return <PageSkeleton label="Loading" hero />;
  if (!data) return <ErrorState title={error && /not found/i.test(error) ? 'Not found' : 'Couldn’t load this page'} message={error} onRetry={retry} />;
  return <div className="relative isolate"><Header eyebrow="Playlist" art={data.artworkUrl} title={data.title} tracks={data.tracks} sub={data.description ?? stats(data.tracks)} /><TrackList tracks={data.tracks} /><Attrib a={data.attribution} /></div>;
}
export const NotFoundPage = () => <PageHeader eyebrow="404" title="Nothing here" subtitle={<>That page doesn’t exist. <Link className="text-accent-ink underline" to="/">Go home</Link></>} />;

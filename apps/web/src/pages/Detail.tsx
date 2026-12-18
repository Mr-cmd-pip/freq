import type { Track } from '@freq/shared';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api';
import { AlbumCard } from '../components/AlbumCard';
import { SaveAlbumButton } from '../components/LibraryControls';
import { TrackList } from '../components/TrackList';
import { Art, ArtistLinks, ErrorBanner, Spinner, SpotifyIcon } from '../components/ui';
import { useAsync } from '../hooks';
import { usePlayer } from '../player/store';

function Header({ art, title, sub, tracks, round, extra }: { art?: string; title: string; sub: React.ReactNode; tracks: Track[]; round?: boolean; extra?: React.ReactNode }) {
  const play = usePlayer((s) => s.playTracks);
  return (
    <header className="mb-6 flex flex-col items-start gap-5 sm:flex-row sm:items-end">
      <Art url={art} size={192} className={round ? '!rounded-full' : ''} />
      <div><h1 className="text-4xl font-bold tracking-tight">{title}</h1><p className="mt-1 text-dim">{sub}</p>
        <button disabled={!tracks.length} onClick={(e) => { if (e.detail > 0) e.currentTarget.blur(); play(tracks, 0); }} className="mt-4 rounded-full bg-accent px-6 py-2 font-semibold text-bg disabled:opacity-40">Play</button>{extra}</div>
    </header>
  );
}
const Attrib = ({ a }: { a: { label: string; url?: string; license?: string } }) => <p className="mt-8 flex items-center gap-2 text-xs text-dim">{a.label === 'Spotify' && <SpotifyIcon />}Metadata from {a.url ? <a className="underline" href={a.url}>{a.label}</a> : a.label}{a.license ? ` · ${a.license}` : ''}</p>;

export function AlbumPage() {
  const { id = '' } = useParams();
  const { data, error, loading } = useAsync(() => api.album(id), `album:${id}`);
  if (loading) return <Spinner />;
  if (!data) return <ErrorBanner message={error} />;
  return <div><Header art={data.artworkUrl} title={data.title} tracks={data.tracks} extra={<SaveAlbumButton album={{ ...data, tracks: undefined } as never} />} sub={<>Album · <ArtistLinks track={data} />{data.releaseDate ? ` · ${data.releaseDate.slice(0, 4)}` : ''}</>} /><TrackList tracks={data.tracks} showArt={false} /><Attrib a={data.attribution} /></div>;
}
export function ArtistPage() {
  const { id = '' } = useParams();
  const { data, error, loading } = useAsync(() => api.artist(id), `artist:${id}`);
  if (loading) return <Spinner />;
  if (!data) return <ErrorBanner message={error} />;
  return (
    <div><Header round art={data.imageUrl ?? data.topTracks[0]?.artworkUrl} title={data.name} tracks={data.topTracks} sub="Artist" />
      <h2 className="mb-2 text-xl font-semibold">Popular</h2><TrackList tracks={data.topTracks} />
      {!!data.albums.length && <><h2 className="mb-2 mt-8 text-xl font-semibold">Albums</h2><div className="-mx-2 flex gap-2 overflow-x-auto">{data.albums.map((a) => <AlbumCard key={a.id} a={a} />)}</div></>}
      <Attrib a={data.attribution} /></div>
  );
}
export function PlaylistPage() {
  const { id = '' } = useParams();
  const { data, error, loading } = useAsync(() => api.playlist(id), `pl:${id}`);
  if (loading) return <Spinner />;
  if (!data) return <ErrorBanner message={error} />;
  return <div><Header art={data.artworkUrl} title={data.title} tracks={data.tracks} sub={data.description ?? 'Playlist'} /><TrackList tracks={data.tracks} /><Attrib a={data.attribution} /></div>;
}
export const NotFoundPage = () => <p className="py-10">Nothing here. <Link className="text-accent underline" to="/">Go home</Link></p>;

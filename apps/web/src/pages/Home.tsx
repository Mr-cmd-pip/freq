import { api } from '../api';
import { AlbumCard } from '../components/AlbumCard';
import { TrackList } from '../components/TrackList';
import { StartTile } from '../components/EmptyState';
import { IconFolder, IconSearch } from '../components/icons';
import { SpotifyIcon } from '../components/ui';
import { TAGLINE, SUBTAGLINE } from '../components/Logo';
import { PageHeader } from '../components/PageHeader';
import { useSession } from '../session';
import { ErrorBanner, Spinner } from '../components/ui';
import { useAsync } from '../hooks';
import { useLibrary } from '../library';

export default function Home() {
  const { data, error, loading } = useAsync(api.home, 'home');
  const recent = useLibrary((s) => s.history), user = useSession((s) => s.user), spotify = useSession((s) => s.spotify);
  if (loading) return <Spinner />;
  return (
    <div>
      <PageHeader eyebrow="Freq" title="Home" subtitle={<>{TAGLINE} {SUBTAGLINE}</>} />
      <ErrorBanner message={error} errors={data?.errors} />
      {!!recent.length && <section aria-label="Recently played" className="mb-10"><h2 className="mb-2 text-xl font-semibold">Recently played</h2><TrackList tracks={recent.slice(0, 5)} /></section>}
      {!data?.shelves.length && !recent.length && (
        <section aria-label="Start listening" className="mb-10">
          <h2 className="mb-3 text-xl font-semibold">Start listening</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <StartTile to="/local" icon={IconFolder} title="Play your own files">Drop in audio and matching <span className="font-mono text-xs">.lrc</span> or <span className="font-mono text-xs">.ttml</span> lyrics. Nothing is uploaded.</StartTile>
            {user
              ? <StartTile to="/search" icon={IconSearch} title="Search">Find tracks in the catalogs you’ve connected.</StartTile>
              : spotify && <StartTile to="/login" icon={() => <SpotifyIcon decorative size={26} />} title="Sign in with Spotify">Search Spotify, keep a library, and play full tracks with Premium.</StartTile>}
          </div>
        </section>
      )}
      {data?.shelves.map((s) => (
        <section key={s.title} aria-label={s.title} className="mb-10">
          <h2 className="text-xl font-semibold">{s.title}</h2>
          {s.note && <p className="mb-2 text-sm text-dim">{s.note}</p>}
          <div className="-mx-2 flex gap-2 overflow-x-auto pb-2">{s.albums.map((a) => <AlbumCard key={a.id} a={a} />)}</div>
        </section>
      ))}
    </div>
  );
}

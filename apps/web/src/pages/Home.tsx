import { api } from '../api';
import { AlbumCard, ArtistCard, PlaylistCard, Shelf } from '../components/cards';
import { StartTile } from '../components/EmptyState';
import { FeaturedSpotlight } from '../components/FeaturedSpotlight';
import { IconFolder, IconSearch } from '../components/icons';
import { TAGLINE, SUBTAGLINE } from '../components/Logo';
import { PageHeader } from '../components/PageHeader';
import { Reveal } from '../components/Reveal';
import { PageSkeleton } from '../components/Skeleton';
import { TrackList } from '../components/TrackList';
import { ErrorBanner, SpotifyIcon } from '../components/ui';
import { useAsync } from '../hooks';
import { useLibrary } from '../library';
import { Welcome } from '../components/Welcome';
import { SiteLinks } from '../components/SiteLinks';
import { GENRES } from '../search/recent';
import { useSession } from '../session';
import { Link } from 'react-router-dom';

const greeting = () => { const h = new Date().getHours(); return h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };
const H2 = ({ children, note }: { children: React.ReactNode; note?: string }) => <><h2 className="text-xl font-semibold tracking-tight">{children}</h2>{note && <p className="mb-3 text-sm text-dim">{note}</p>}</>;

export default function Home() {
  const { data, error, loading } = useAsync(api.home, 'home');
  const recent = useLibrary((s) => s.history), playlists = useLibrary((s) => s.playlists), user = useSession((s) => s.user), spotify = useSession((s) => s.spotify);
  if (loading) return <PageSkeleton label="Loading Home" hero rows={4} />;
  const featuredShelf = data?.shelves[0], featured = featuredShelf?.albums[0];
  const empty = !data?.shelves.length && !data?.popular && !data?.artists && !recent.length;
  const half = Math.ceil((data?.popular?.tracks.length ?? 0) / 2), chart = data?.popular?.tracks ?? [];
  return (
    <div>
      {user
        ? <PageHeader title={`${greeting()}, ${user.displayName}`} subtitle={`${TAGLINE} ${SUBTAGLINE}`} />
        : <PageHeader title="Home" subtitle={<>{TAGLINE} {SUBTAGLINE}</>} />}
      <Welcome after={<Link to="/experience" className="mb-6 flex max-w-2xl items-center justify-between gap-4 rounded-xl border border-line bg-surface px-4 py-3 hover:bg-hover">
        <span><span className="block text-sm font-medium">Experience Freq</span><span className="block text-xs text-dim">A short demo of lyrics that follow the song. No account needed.</span></span>
        <span aria-hidden className="text-dim">→</span>
      </Link>} />
      <ErrorBanner message={error} errors={data?.errors} />
      {featured && featuredShelf && <Reveal className="mb-10"><FeaturedSpotlight album={featured} eyebrow={`Featured · ${featuredShelf.title}`} /></Reveal>}
      {!!recent.length && <Reveal delay={0.05} className="mb-10"><section aria-label="Recently played"><H2>Recently played</H2><TrackList tracks={recent.slice(0, 5)} /></section></Reveal>}
      {!!chart.length && (
        <Reveal delay={0.1} className="mb-10">
          <section aria-label={data!.popular!.title}>
            <H2 note={data!.popular!.note}>{data!.popular!.title}</H2>
            <div className="grid gap-x-8 main-lg:grid-cols-2">
              <TrackList tracks={chart.slice(0, half)} queue={chart} context="compact" />
              <TrackList tracks={chart.slice(half)} queue={chart} offset={half} context="compact" />
            </div>
          </section>
        </Reveal>
      )}
      {user && !!playlists.length && <Shelf title="Your playlists">{playlists.map((p) => <PlaylistCard key={p.id} id={p.id} name={p.name} count={p.trackCount} />)}</Shelf>}
      {data?.shelves.map((s) => <Shelf key={s.title} title={s.title} note={s.note}>{s.albums.map((a) => <AlbumCard key={a.id} a={a} />)}</Shelf>)}
      {data?.artists && <Shelf title={data.artists.title} note={data.artists.note}>{data.artists.artists.map((a) => <ArtistCard key={a.id} a={a} />)}</Shelf>}
      {!empty && (
        <section aria-label="Genres and moods" className="mb-10">
          <H2 note="Start a search from a genre or mood.">Genres and moods</H2>
          <ul className="grid grid-cols-2 gap-2 main-md:grid-cols-3 main-lg:grid-cols-5">
            {GENRES.map(([label, q, hue]) => (
              <li key={q}><Link to={`/search?q=${encodeURIComponent(q)}`} className="flex h-14 items-center gap-3 rounded-lg border border-line bg-surface px-4 text-sm font-medium hover:bg-raised">
                <span aria-hidden className="size-2.5 rounded-full" style={{ background: `hsl(${hue} 70% 62%)` }} />{label}</Link></li>
            ))}
          </ul>
        </section>
      )}
      {empty && (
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
      <SiteLinks />
    </div>
  );
}

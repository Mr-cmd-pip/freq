import { api } from '../api';
import { AlbumCard } from '../components/AlbumCard';
import { TrackList } from '../components/TrackList';
import { TAGLINE, SUBTAGLINE } from '../components/Logo';
import { ErrorBanner, Spinner } from '../components/ui';
import { useAsync } from '../hooks';
import { useLibrary } from '../library';

export default function Home() {
  const { data, error, loading } = useAsync(api.home, 'home');
  const recent = useLibrary((s) => s.history);
  if (loading) return <Spinner />;
  return (
    <div>
      <h1 className="text-3xl font-bold tracking-tight">Home</h1>
      <p className="mb-6 mt-1 text-dim">{TAGLINE} <span>{SUBTAGLINE}</span></p>
      <ErrorBanner message={error} errors={data?.errors} />
      {!!recent.length && <section aria-label="Recently played" className="mb-10"><h2 className="mb-2 text-xl font-semibold">Recently played</h2><TrackList tracks={recent.slice(0, 5)} /></section>}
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

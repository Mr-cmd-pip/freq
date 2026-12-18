import { api } from '../api';
import { Spinner, SpotifyLogo } from '../components/ui';
import { useAsync } from '../hooks';

export default function Credits() {
  const { data, loading } = useAsync(api.providers, 'providers');
  if (loading) return <Spinner />;
  return (
    <div className="max-w-2xl">
      <h1 className="mb-4 text-3xl font-bold tracking-tight">Credits &amp; licenses</h1>
      <p className="mb-4 text-dim">Freq only plays audio that its sources permit: 30-second previews from iTunes, full tracks from Creative Commons catalogs (Jamendo), and Spotify for connected Premium accounts.</p>
      <ul className="space-y-3">{data?.providers.map((p) => (
        <li key={p.provider} className="rounded-lg border border-line bg-surface p-4">
          <p className="font-medium">{p.provider === 'spotify' ? <a href={p.url} target="_blank" rel="noreferrer" aria-label="Spotify"><SpotifyLogo height={24} /></a> : p.url ? <a className="underline" href={p.url} target="_blank" rel="noreferrer">{p.label}</a> : p.label}</p>
          {p.license && <p className="text-sm text-dim">{p.license}</p>}
        </li>))}</ul>
      <p className="mt-6 text-sm text-dim">Jamendo tracks carry their own Creative Commons license, shown on the track.</p>
    </div>
  );
}

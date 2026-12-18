import { api } from '../api';
import { PageHeader } from '../components/PageHeader';
import { Spinner, SpotifyLogo } from '../components/ui';
import { useAsync } from '../hooks';

export default function Credits() {
  const { data, loading } = useAsync(api.providers, 'providers');
  if (loading) return <Spinner />;
  return (
    <div className="max-w-2xl">
      <PageHeader title="Credits & licenses" subtitle="Freq only plays audio that its sources permit: full tracks from Creative Commons catalogs (Jamendo), and Spotify for connected Premium accounts." />
      <ul className="space-y-3">{data?.providers.map((p) => (
        <li key={p.provider} className="rounded-lg border border-line bg-surface p-4">
          <p className="font-medium">{p.provider === 'spotify' ? <a href={p.url} target="_blank" rel="noreferrer" aria-label="Spotify"><SpotifyLogo height={24} /></a> : p.url ? <a className="underline" href={p.url} target="_blank" rel="noreferrer">{p.label}</a> : p.label}</p>
          {p.license && <p className="text-sm text-dim">{p.license}</p>}
        </li>))}</ul>
      <p className="mt-6 text-sm text-dim">Jamendo tracks carry their own Creative Commons license, shown on the track. Each track menu links back to the track on its source.</p>
      {data?.providers.some((p) => p.provider === 'audius') && <p className="mt-3 text-sm text-dim">Audius tracks are streamed from <a className="underline" href="https://audius.co" target="_blank" rel="noreferrer">Audius</a> and stay under each artist’s own terms. Audius’s <a className="underline" href="https://audius.co/legal/terms-of-use" target="_blank" rel="noreferrer">Terms of Use</a>, <a className="underline" href="https://audius.co/documents/ApiTerms.pdf" target="_blank" rel="noreferrer">API Terms</a> and <a className="underline" href="https://audius.co/legal/privacy-policy" target="_blank" rel="noreferrer">Privacy Policy</a> apply.</p>}
      <p className="mt-3 text-sm text-dim">Recording identifiers, release dates and some missing cover art are matched through <a className="underline" href="https://musicbrainz.org" target="_blank" rel="noreferrer">MusicBrainz</a> and the <a className="underline" href="https://musicbrainz.org/doc/Cover_Art_Archive" target="_blank" rel="noreferrer">Cover Art Archive</a>. Cover Art Archive images are community-uploaded and may belong to their artists and labels.</p>
    </div>
  );
}

import type { ProviderError, Track } from '@freq/shared';
import { Link } from 'react-router-dom';
import { asset } from '../api';
import { playbackLabel } from '../lib';

export function Art({ url, size = 48, className = '' }: { url?: string; size?: number; className?: string }) {
  return url
    ? <img src={asset(url)} alt="" width={size} height={size} loading="lazy" className={`rounded-md object-cover bg-raised ${className}`} style={{ width: size, height: size }} />
    : <div aria-hidden className={`rounded-md bg-raised ${className}`} style={{ width: size, height: size }} />;
}

/** Provider failures are shown, never swallowed. */
export function ErrorBanner({ errors, message }: { errors?: ProviderError[]; message?: string }) {
  if (!errors?.length && !message) return null;
  return (
    <div role="alert" className="mb-4 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
      {message && <p>{message}</p>}
      {errors?.map((e) => <p key={e.provider}><strong className="capitalize">{e.provider}</strong>{e.status ? ` (${e.status})` : ''}: {e.message}</p>)}
    </div>
  );
}

export const Badge = ({ track }: { track: Track }) => {
  const k = track.playback.kind;
  const tone = k === 'full' ? 'text-accent border-accent/50' : k === 'none' ? 'text-red-300 border-red-400/40' : 'text-dim border-line';
  return <span title={track.playback.kind === 'none' ? track.playback.reason : undefined} className={`shrink-0 rounded border px-1.5 py-0.5 text-[11px] ${tone}`}>{playbackLabel(track.playback)}</span>;
};

export const Spinner = () => <p role="status" className="py-10 text-center text-dim">Loading…</p>;

export function ArtistLinks({ track }: { track: Pick<Track, 'artists'> }) {
  return <>{track.artists.map((a, i) => (
    <span key={i}>{i > 0 && ', '}{a.id ? <Link className="hover:underline" to={`/artist/${a.id}`}>{a.name}</Link> : a.name}</span>
  ))}</>;
}

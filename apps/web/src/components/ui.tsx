import type { ProviderError, Track } from '@freq/shared';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { asset } from '../api';
import { LogoMark } from './Logo';
import { playbackLabel } from '../lib';

/** Jamendo resizes covers on request (`width=`): ask for ~2x the displayed size instead of always 300 px, so a 44 px thumbnail isn't a 300 px download. */
const sized = (u: string | undefined, size: number | string) => {
  if (!u || typeof size !== 'number' || !u.includes('usercontent.jamendo.com')) return u;
  return u.replace(/([?&]width=)\d+/, `$1${Math.min(300, Math.max(100, Math.ceil((size * 2) / 50) * 50))}`);
};

/** True once this image URL failed to load (a provider's image server can 500 for single covers); the caller then draws the placeholder instead of a blank box. */
function useBroken(url?: string) {
  const [badUrl, setBad] = useState<string>();   // remembering *which* URL failed means a new URL is tried afresh, with no reset effect
  return [!!url && badUrl === url, () => setBad(url)] as const;
}

export function Art({ url, size = 48, className = '' }: { url?: string; size?: number | string; className?: string }) {
  const [bad, onError] = useBroken(url);
  return url && !bad
    ? <img src={asset(sized(url, size))} onError={onError} alt="" width={size} height={size} loading="lazy" className={`rounded-md object-cover bg-raised ${className}`} style={{ width: size, height: size }} />
    : <div aria-hidden className={`grid place-items-center rounded-md bg-gradient-to-br from-raised to-surface text-white/20 ${className}`} style={{ width: size, height: size }}>{typeof size === 'number' && size >= 40 && <LogoMark size={Math.round(size * 0.42)} />}</div>;
}

/** Square cover with a reserved aspect ratio (no layout shift while the image loads) and a Freq-mark fallback. */
export function Cover({ url, round = false, className = '' }: { url?: string; round?: boolean; className?: string }) {
  const shape = round ? 'rounded-full' : 'rounded-lg', [bad, onError] = useBroken(url);
  return url && !bad
    ? <img src={asset(url)} onError={onError} alt="" loading="lazy" decoding="async" className={`aspect-square w-full bg-raised object-cover ${shape} ${className}`} />
    : <div aria-hidden className={`grid aspect-square w-full place-items-center bg-gradient-to-br from-raised to-surface text-faint ${shape} ${className}`}><LogoMark size={36} /></div>;
}

/** Provider failures are shown, never swallowed. */
const wait = (ms?: number) => (ms && ms > 0 ? ` Try again in about ${Math.max(1, Math.ceil(ms / 1000))} s.` : '');
export function ErrorBanner({ errors, message }: { errors?: ProviderError[]; message?: string }) {
  if (!errors?.length && !message) return null;
  return (
    <div role="alert" className="mb-4 rounded-lg border border-warn-line bg-warn-bg px-4 py-3 text-sm text-warn-ink">
      {message && <p>{message}</p>}
      {errors?.map((e) => <p key={`${e.provider}${e.code ?? ''}`}><strong className="capitalize">{e.provider}</strong>{e.status ? ` (${e.status})` : ''}: {e.message}.{wait(e.retryAfterMs)}{e.stale ? '' : ' The other sources are unaffected.'}</p>)}
    </div>
  );
}

/** Official Spotify marks (unmodified, from Spotify's design assets). Icon minimum size per guidelines: 21px; full logo: 70px wide. */
export const SpotifyIcon = ({ size = 21, className = '', decorative = false }: { size?: number; className?: string; decorative?: boolean }) => <img src="/spotify/icon-white.svg" alt={decorative ? '' : 'Spotify'} width={size} height={size} style={{ minWidth: Math.max(size, 21), minHeight: Math.max(size, 21) }} className={`shrink-0 ${className}`} />; // never below Spotify's 21px minimum, even in a squeezed flex row
export const SpotifyLogo = ({ height = 24, className = '' }: { height?: number; className?: string }) => <img src="/spotify/logo-full-white.svg" alt="Spotify" height={height} style={{ height, width: 'auto', minWidth: 70 }} className={`shrink-0 ${className}`} />; // never below Spotify's 70px minimum

export const Badge = ({ track }: { track: Track }) => {
  const k = track.playback.kind;
  // Spotify content carries the Spotify mark and links back to the item on Spotify (design guidelines).
  if (track.provider === 'spotify') return <a href={track.attribution.url ?? 'https://open.spotify.com'} target="_blank" rel="noreferrer" aria-label={`Open ${track.title} on Spotify`} title={k === 'none' && track.playback.kind === 'none' ? track.playback.reason : 'Open on Spotify'} className="shrink-0"><SpotifyIcon className={k === 'none' ? 'opacity-40' : ''} /></a>;
  if (track.provider === 'local') return <span className="shrink-0 rounded border border-line px-1.5 py-0.5 text-[11px] text-dim">Local</span>;
  if (k === 'full') return null;   // plain full playback is the default; only exceptions get a badge
  const tone = k === 'none' ? 'text-red-300 border-red-400/40' : 'text-dim border-line';
  return <span title={track.playback.kind === 'none' ? track.playback.reason : undefined} className={`shrink-0 rounded border px-1.5 py-0.5 text-[11px] ${tone}`}>{playbackLabel(track.playback)}</span>;
};

export const Spinner = () => <p role="status" className="py-10 text-center text-dim">Loading…</p>;

export function ArtistLinks({ track }: { track: Pick<Track, 'artists'> }) {
  return <>{track.artists.map((a, i) => (
    <span key={i}>{i > 0 && ', '}{a.id ? <Link className="hover:underline" to={`/artist/${a.id}`}>{a.name}</Link> : a.name}</span>
  ))}</>;
}

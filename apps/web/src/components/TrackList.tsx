import type { Track } from '@freq/shared';
import { fmt } from '../lib';
import { currentTrack, usePlayer } from '../player/store';
import { LikeButton } from './LibraryControls';
import { TrackMenu } from './TrackMenu';
import { Art, Badge } from './ui';

/** `album`: the page already says whose album it is, so rows drop the repeated album and artist columns. `compact`: narrow columns (chart halves) keep only the title block. */
const flat = (x: string) => x.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
/** Singles are released as an album named after the track (sometimes with the artist in front): repeating that adds nothing. */
export const showAlbum = (t: Track) => !!t.album?.title && ![flat(t.title), ...t.artists.map((a) => flat(`${a.name}${t.title}`))].includes(flat(t.album.title));

export function TrackList({ tracks, showArt = true, context, queue, offset = 0 }: { tracks: Track[]; showArt?: boolean; context?: 'album' | 'compact'; /** play from this longer list (rows are a slice of it starting at `offset`) */ queue?: Track[]; offset?: number }) {
  const playTracks = usePlayer((s) => s.playTracks);
  const nowId = usePlayer((s) => currentTrack(s)?.id), status = usePlayer((s) => s.status);
  if (!tracks.length) return <p className="py-8 text-dim">No tracks.</p>;
  return (
    <ul aria-label="Tracks" className="divide-y divide-line/50">
      {tracks.map((t, i) => {
        const isNow = nowId === t.id, off = t.playback.kind === 'none';
        return (
          <li key={t.id} className="group flex items-center gap-1 sm:gap-3 rounded-lg px-2 py-2 hover:bg-hover focus-within:bg-hover">
            <button onClick={(e) => { if (e.detail > 0) e.currentTarget.blur(); playTracks(queue ?? tracks, offset + i); }}
              data-row-play className="flex min-w-0 flex-1 items-center gap-3 text-left">
              <span className="sr-only">Play </span>
              {showArt ? <Art url={t.artworkUrl} size={44} /> : <span aria-hidden className="w-6 text-center font-mono text-xs tabular-nums text-dim">{offset + i + 1}</span>}
              <span className="min-w-0">
                <span title={t.title} className={`block truncate ${isNow ? 'text-accent-ink' : off ? 'text-dim' : ''}`}>{t.title}{isNow && status === 'playing' && <span className="sr-only"> (playing)</span>}</span>
                <span className="block truncate text-sm text-dim">{t.artists.map((a) => a.name).join(', ')}{showAlbum(t) && context !== 'album' ? ` · ${t.album!.title}` : ''}</span>
              </span>
            </button>
            <Badge track={t} />
            <LikeButton track={t} />
            <span className="hidden w-10 text-right font-mono text-xs tabular-nums text-dim sm:block">{fmt(t.durationMs / 1000)}</span>
            <TrackMenu track={t} />
          </li>
        );
      })}
    </ul>
  );
}

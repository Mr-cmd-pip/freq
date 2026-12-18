import type { Track } from '@freq/shared';
import { Link } from 'react-router-dom';
import { fmt } from '../lib';
import { currentTrack, usePlayer } from '../player/store';
import { AddToPlaylistButton, LikeButton } from './LibraryControls';
import { Art, ArtistLinks, Badge } from './ui';

export function TrackList({ tracks, showArt = true }: { tracks: Track[]; showArt?: boolean }) {
  const playTracks = usePlayer((s) => s.playTracks), addToQueue = usePlayer((s) => s.addToQueue);
  const nowId = usePlayer((s) => currentTrack(s)?.id), status = usePlayer((s) => s.status);
  if (!tracks.length) return <p className="py-8 text-dim">No tracks.</p>;
  return (
    <ul aria-label="Tracks" className="divide-y divide-line/50">
      {tracks.map((t, i) => {
        const isNow = nowId === t.id, off = t.playback.kind === 'none';
        return (
          <li key={t.id} className="group flex items-center gap-1 sm:gap-3 rounded-lg px-2 py-2 hover:bg-surface focus-within:bg-surface">
            <button onClick={(e) => { if (e.detail > 0) e.currentTarget.blur(); playTracks(tracks, i); }}
              className="flex min-w-0 flex-1 items-center gap-3 text-left">
              <span className="sr-only">Play </span>
              {showArt ? <Art url={t.artworkUrl} size={44} /> : <span aria-hidden className="w-6 text-center text-sm text-dim">{i + 1}</span>}
              <span className="min-w-0">
                <span className={`block truncate ${isNow ? 'text-accent' : off ? 'text-dim' : ''}`}>{t.title}{isNow && status === 'playing' && <span className="sr-only"> (playing)</span>}</span>
                <span className="block truncate text-sm text-dim">{t.artists.map((a) => a.name).join(', ')}{t.album ? ` · ${t.album.title}` : ''}</span>
              </span>
            </button>
            <span className="hidden text-sm text-dim sm:block"><ArtistLinks track={t} /></span>
            {t.album?.id && <Link to={`/album/${t.album.id}`} className="hidden text-sm text-dim hover:underline lg:block">Album</Link>}
            <Badge track={t} />
            <LikeButton track={t} /><AddToPlaylistButton track={t} />
            <button onClick={() => addToQueue(t)} aria-label={`Add ${t.title} to queue`} className="rounded px-1.5 py-1 text-dim [@media(hover:hover)]:opacity-0 hover:text-ink focus:opacity-100 group-hover:opacity-100">＋</button>
            <span className="hidden w-10 text-right font-mono text-xs tabular-nums text-dim sm:block">{fmt(t.durationMs / 1000)}</span>
          </li>
        );
      })}
    </ul>
  );
}

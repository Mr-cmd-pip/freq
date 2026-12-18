import type { Album } from '@freq/shared';
import { Play } from 'lucide-react';
import { Link } from 'react-router-dom';
import { playAlbum } from '../player/playEntity';
import { Cover } from './ui';

/** Artwork-led hero on a flat raised surface: the cover is the one color moment. Kept short on purpose. */
export function FeaturedSpotlight({ album, eyebrow }: { album: Omit<Album, 'tracks'>; eyebrow: string }) {
  return (
    <section aria-label="Featured release" className="overflow-hidden rounded-xl border border-line bg-surface">
      <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-end sm:gap-7 sm:p-7">
        <div className="w-36 shrink-0 sm:w-48"><Cover url={album.artworkUrl} className="shadow-xl shadow-black/30" /></div>
        <div className="min-w-0">
          <p className="mb-2 text-xs text-dim">{eyebrow}</p>
          <h2 className="line-clamp-2 text-3xl font-semibold tracking-tight sm:text-4xl">{album.title}</h2>
          <p className="mt-1 text-dim">{album.artists.map((a) => a.name).join(', ')}{album.releaseDate ? ` · ${album.releaseDate.slice(0, 4)}` : ''}</p>
          <div className="mt-5 flex flex-wrap gap-3">
            <button onClick={() => void playAlbum(album.id)} aria-label={`Play featured album ${album.title}`} className="inline-flex h-11 items-center gap-2 rounded-lg bg-accent px-6 font-semibold text-on-accent"><Play size={16} fill="currentColor" aria-hidden />Play</button>
            <Link to={`/album/${album.id}`} className="inline-flex h-11 items-center rounded-lg border border-field px-4 hover:bg-raised">View album</Link>
          </div>
        </div>
      </div>
    </section>
  );
}

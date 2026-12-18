import type { Album } from '@freq/shared';
import { Play } from 'lucide-react';
import { Link } from 'react-router-dom';
import { playAlbum } from '../player/playEntity';
import { useArtworkColors } from './ArtBackdrop';
import { Cover } from './ui';

/** Artwork-led hero. The wash is derived from the cover; brand colors stay in the controls. Kept short on purpose. */
export function FeaturedSpotlight({ album, eyebrow }: { album: Omit<Album, 'tracks'>; eyebrow: string }) {
  const [c1, c2] = useArtworkColors(album.artworkUrl, album.title);
  return (
    <section aria-label="Featured release" className="relative isolate overflow-hidden rounded-xl border border-line">
      <div aria-hidden className="absolute inset-0 -z-10" style={{ background: `radial-gradient(ellipse 70% 120% at 15% 0%, color-mix(in srgb, ${c1} 38%, transparent), transparent 70%), radial-gradient(ellipse 60% 100% at 95% 100%, color-mix(in srgb, ${c2} 24%, transparent), transparent 70%)` }} />
      <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-end sm:gap-7 sm:p-7">
        <div className="w-36 shrink-0 sm:w-48"><Cover url={album.artworkUrl} className="shadow-xl shadow-black/30" /></div>
        <div className="min-w-0">
          <p className="mb-2 font-mono text-[11px] uppercase tracking-[0.18em] text-dim">{eyebrow}</p>
          <h2 className="line-clamp-2 text-3xl font-extrabold tracking-tight sm:text-4xl">{album.title}</h2>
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

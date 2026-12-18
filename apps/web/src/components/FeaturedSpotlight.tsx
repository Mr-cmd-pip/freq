import type { Album } from '@freq/shared';
import { Play } from 'lucide-react';
import { Link } from 'react-router-dom';
import { asset } from '../api';
import { playAlbum } from '../player/playEntity';
import { artFxAllowed, useArtworkColors } from './ArtBackdrop';
import { SaveAlbumButton } from './LibraryControls';
import { Cover } from './ui';

/** Artwork-led hero. Its colors come from the cover (mixed into the dark base so text always keeps contrast), and a blurred copy of the cover fills the right-hand width. Stays dark in every theme. */
export function FeaturedSpotlight({ album, eyebrow }: { album: Omit<Album, 'tracks'>; eyebrow: string }) {
  const [c1, c2] = useArtworkColors(album.artworkUrl, album.id), fx = artFxAllowed(album.id);
  const base = '#101012';
  return (
    <section data-theme="dark" aria-label="Featured release" className="relative isolate overflow-hidden rounded-2xl border border-line text-ink"
      style={{ background: `linear-gradient(110deg, color-mix(in srgb, ${c1} 42%, ${base}) 0%, color-mix(in srgb, ${c2} 26%, ${base}) 55%, ${base} 100%)` }}>
      {album.artworkUrl && fx && (
        <img aria-hidden alt="" src={asset(album.artworkUrl)} className="pointer-events-none absolute inset-y-0 right-0 -z-10 hidden h-full w-1/2 scale-125 object-cover opacity-40 blur-2xl [mask-image:linear-gradient(to_left,black,transparent)] sm:block" />
      )}
      <div className="flex flex-col gap-6 p-6 sm:flex-row sm:items-end sm:gap-9 sm:p-8 main-lg:p-10">
        <div className="w-44 shrink-0 sm:w-52 main-lg:w-64"><Cover url={album.artworkUrl} className="shadow-2xl shadow-black/50" /></div>
        <div className="min-w-0 flex-1">
          <p className="mb-3 text-sm text-white/70">{eyebrow}</p>
          <h2 title={album.title} className="line-clamp-2 text-3xl font-semibold tracking-tight sm:text-4xl main-lg:text-5xl">{album.title}</h2>
          <p className="mt-2 text-lg text-white/70">{album.artists.map((a) => a.name).join(', ')}{album.releaseDate ? ` · ${album.releaseDate.slice(0, 4)}` : ''}</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button onClick={() => void playAlbum(album.id)} aria-label={`Play featured album ${album.title}`} className="inline-flex h-11 items-center gap-2 rounded-lg bg-accent px-6 font-semibold text-on-accent"><Play size={16} fill="currentColor" aria-hidden />Play</button>
            <Link to={`/album/${album.id}`} className="inline-flex h-11 items-center rounded-lg border border-white/35 px-4 hover:bg-white/10">View album</Link>
            <SaveAlbumButton album={album} />
          </div>
        </div>
      </div>
    </section>
  );
}

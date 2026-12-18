import type { Album, ArtistCard as ArtistCardT } from '@freq/shared';
import { Play } from 'lucide-react';
import { Link } from 'react-router-dom';
import { playAlbum } from '../player/playEntity';
import { Cover } from './ui';

const playBtn = 'absolute bottom-2 right-2 grid size-10 place-items-center rounded-full bg-accent text-on-accent shadow-md transition duration-150 ease-out opacity-0 translate-y-1 group-hover:translate-y-0 group-hover:opacity-100 focus-visible:translate-y-0 focus-visible:opacity-100 [@media(hover:none)]:translate-y-0 [@media(hover:none)]:opacity-100';

/** Artwork leads; the play control appears on hover and keyboard focus (always visible on touch). */
export function AlbumCard({ a, className = 'w-40 shrink-0 snap-start' }: { a: Omit<Album, 'tracks'>; className?: string }) {
  return (
    <div className={`group ${className}`}>
      <div className="relative overflow-hidden rounded-lg">
        <Link to={`/album/${a.id}`} tabIndex={-1} aria-hidden><Cover url={a.artworkUrl} className="transition-transform duration-300 ease-out group-hover:scale-[1.03]" /></Link>
        <button onClick={() => void playAlbum(a.id)} aria-label={`Play ${a.title}`} className={playBtn}><Play size={18} fill="currentColor" aria-hidden /></button>
      </div>
      <Link to={`/album/${a.id}`} className="mt-2 block truncate text-sm font-medium hover:underline">{a.title}</Link>
      <p className="truncate text-xs text-dim">{a.artists.map((x) => x.name).join(', ')}{a.releaseDate ? ` · ${a.releaseDate.slice(0, 4)}` : ''}</p>
    </div>
  );
}

export function ArtistCard({ a, className = 'w-36 shrink-0 snap-start' }: { a: ArtistCardT; className?: string }) {
  return (
    <Link to={`/artist/${a.id}`} className={`group block text-center ${className}`}>
      <div className="overflow-hidden rounded-full"><Cover url={a.imageUrl} round className="transition-transform duration-300 ease-out group-hover:scale-[1.04]" /></div>
      <p className="mt-2 truncate text-sm font-medium group-hover:underline">{a.name}</p>
      <p className="text-xs text-dim">Artist</p>
    </Link>
  );
}

/** A titled, horizontally scrolling shelf (swipe on touch, snap points, keyboard-focusable children). */
export function Shelf({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="mb-10">
      <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
      {note && <p className="mb-3 text-sm text-dim">{note}</p>}
      <div className={`-mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-2 md:-mx-8 md:px-8 ${note ? '' : 'mt-3'}`}>{children}</div>
    </section>
  );
}

/** One of the signed-in user's own playlists. */
export function PlaylistCard({ id, name, count, className = 'w-40 shrink-0 snap-start' }: { id: string | number; name: string; count: number; className?: string }) {
  return (
    <Link to={`/me/playlist/${id}`} className={`group block ${className}`}>
      <div className="overflow-hidden rounded-lg"><Cover className="transition-transform duration-300 ease-out group-hover:scale-[1.03]" /></div>
      <p className="mt-2 truncate text-sm font-medium group-hover:underline">{name}</p>
      <p className="text-xs text-dim">{count} {count === 1 ? 'song' : 'songs'}</p>
    </Link>
  );
}

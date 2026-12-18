import type { Album } from '@freq/shared';
import { Link } from 'react-router-dom';
import { Art } from './ui';

export function AlbumCard({ a }: { a: Omit<Album, 'tracks'> }) {
  return (
    <Link to={`/album/${a.id}`} className="block w-40 shrink-0 rounded-lg p-2 hover:bg-surface">
      <Art url={a.artworkUrl} size={144} className="w-full" />
      <p className="mt-2 truncate text-sm font-medium">{a.title}</p>
      <p className="truncate text-xs text-dim">{a.artists.map((x) => x.name).join(', ')}</p>
    </Link>
  );
}

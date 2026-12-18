import type { Track } from '@freq/shared';
import { Disc3, ExternalLink, Heart, ListEnd, ListPlus, ListStart, MoreHorizontal, User } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useLibrary } from '../library';
import { usePlayer } from '../player/store';
import { useSession } from '../session';
import { usePicker } from './LibraryControls';
import { Menu, type MenuItem } from './Menu';

/** Only http(s) links ever leave the app (attribution URLs come from third-party APIs). */
const safeUrl = (u?: string) => (u && /^https?:\/\//i.test(u) ? u : undefined);

/** Per-track "More" menu: queue actions, like, add to playlist, go to artist / album. Every item does something for this track or is left out. */
export function TrackMenu({ track, onRemove }: { track: Track; onRemove?: { label: string; run: () => void } }) {
  const nav = useNavigate(), add = usePlayer((s) => s.addToQueue), signedIn = !!useSession((s) => s.user);
  const liked = useLibrary((s) => s.likeIds.has(track.id)), toggleLike = useLibrary((s) => s.toggleLike), openPicker = usePicker((s) => s.open);
  const src = safeUrl(track.attribution.url), local = track.provider === 'local', artist = track.artists.find((a) => a.id), off = track.playback.kind === 'none';
  const items: MenuItem[] = [
    ...(off ? [] : [
      { label: 'Play next', icon: <ListStart size={16} aria-hidden />, onSelect: () => add(track, true) } as MenuItem,
      { label: 'Add to queue', icon: <ListEnd size={16} aria-hidden />, onSelect: () => add(track) } as MenuItem,
    ]),
    ...(local ? [] : [
      { label: liked ? 'Remove from liked songs' : 'Add to liked songs', icon: <Heart size={16} aria-hidden />, onSelect: () => (signedIn ? void toggleLike(track) : nav('/login')) } as MenuItem,
      { label: 'Add to playlist…', icon: <ListPlus size={16} aria-hidden />, onSelect: () => (signedIn ? openPicker(track) : nav('/login')) } as MenuItem,
    ]),
    ...(artist || track.album?.id ? ['separator' as const] : []),
    ...(artist ? [{ label: `Go to ${artist.name}`, icon: <User size={16} aria-hidden />, onSelect: () => nav(`/artist/${artist.id}`) } as MenuItem] : []),
    ...(track.album?.id ? [{ label: 'Go to album', icon: <Disc3 size={16} aria-hidden />, onSelect: () => nav(`/album/${track.album!.id}`) } as MenuItem] : []),
    // Jamendo's terms require a link from each track back to its Jamendo page, and a track we cannot play here is still reachable at its source.
    ...(src && !local && track.provider !== 'mock' ? [{ label: `Open on ${track.attribution.label}`, icon: <ExternalLink size={16} aria-hidden />, hint: track.attribution.license, onSelect: () => void window.open(src, '_blank', 'noopener,noreferrer') } as MenuItem] : []),
    ...(onRemove ? ['separator' as const, { label: onRemove.label, onSelect: onRemove.run } as MenuItem] : []),
  ];
  return <Menu label={`More options for ${track.title}`} trigger={<MoreHorizontal size={18} aria-hidden />} items={items} />;
}

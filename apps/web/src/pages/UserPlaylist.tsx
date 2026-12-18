import { Reorder, useDragControls } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import type { Track } from '@freq/shared';
import { api, type UserPlaylist } from '../api';
import { Art, ArtistLinks, Badge, ErrorBanner, Spinner } from '../components/ui';
import { fmt } from '../lib';
import { useLibrary } from '../library';
import { currentTrack, usePlayer } from '../player/store';
import { useSession } from '../session';

type Item = UserPlaylist['items'][number];

function Row({ it, i, n, onDragStart, onDragEnd, move, remove, play, isNow }: { it: Item; i: number; n: number; onDragStart(): void; onDragEnd(): void; move(d: number): void; remove(): void; play(): void; isNow: boolean }) {
  const controls = useDragControls(), t = it.track;
  return (
    <Reorder.Item value={it} dragListener={false} dragControls={controls} onDragStart={onDragStart} onDragEnd={onDragEnd} className="group flex items-center gap-2 rounded-lg bg-bg px-2 py-2 hover:bg-surface focus-within:bg-surface">
      <span onPointerDown={(e) => controls.start(e)} aria-hidden title="Drag to reorder" className="cursor-grab touch-none select-none px-1 text-dim">⠿</span>
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <button onClick={(e) => { if (e.detail > 0) e.currentTarget.blur(); play(); }} className="flex min-w-0 items-center gap-3 text-left">
          <span className="sr-only">Play </span><Art url={t.artworkUrl} size={40} />
          <span className={`truncate ${isNow ? 'text-accent-ink' : ''}`}>{t.title}</span>
        </button>
        <span className="hidden min-w-0 truncate text-sm text-dim sm:block"><ArtistLinks track={t} /></span>
      </div>
      <Badge track={t} />
      {/* keyboard / screen-reader alternative to dragging */}
      <button onClick={() => move(-1)} disabled={i === 0} aria-label={`Move ${t.title} up`} className="rounded px-1.5 text-dim hover:text-ink disabled:opacity-20">↑</button>
      <button onClick={() => move(1)} disabled={i === n - 1} aria-label={`Move ${t.title} down`} className="rounded px-1.5 text-dim hover:text-ink disabled:opacity-20">↓</button>
      <button onClick={remove} aria-label={`Remove ${t.title} from playlist`} className="rounded px-1.5 text-dim hover:text-red-300">✕</button>
      <span className="w-10 text-right font-mono text-xs tabular-nums text-dim">{fmt(t.durationMs / 1000)}</span>
    </Reorder.Item>
  );
}

export default function UserPlaylistPage() {
  const { id = '' } = useParams(), pid = Number(id), nav = useNavigate();
  const user = useSession((s) => s.user), ready = useSession((s) => s.ready);
  const [pl, setPl] = useState<{ id: number; name: string } | null>(null), [items, setItems] = useState<Item[]>([]), [err, setErr] = useState<string | null>(null), [loading, setLoading] = useState(true);
  const latest = useRef(items), dragBefore = useRef(items); // latest = order on screen; dragBefore = order when the current drag began
  useEffect(() => { latest.current = items; }, [items]);
  const nowId = usePlayer((s) => currentTrack(s)?.id), playTracks = usePlayer((s) => s.playTracks);

  useEffect(() => {
    if (!user) return;
    let live = true;
    api.userPlaylist(pid).then((p) => { if (live) { setPl({ id: p.id, name: p.name }); setItems(p.items); setLoading(false); } }, (e: Error) => { if (live) { setErr(e.message); setLoading(false); } });
    return () => { live = false; };
  }, [pid, user]);

  if (!ready) return <Spinner />;
  if (!user) return <Navigate to="/login" replace />;
  if (loading) return <Spinner />;
  if (!pl) return <ErrorBanner message={err ?? 'Playlist not found.'} />;

  const persist = async (before: Item[]) => { // save the order currently on screen; roll back and say so if the server refuses
    try { await api.reorderPlaylist(pl.id, latest.current.map((x) => x.itemId)); } catch (e) { setItems(before); setErr(`Couldn’t save the new order: ${(e as Error).message}`); }
  };
  const tracks: Track[] = items.map((x) => x.track);
  return (
    <div>
      <header className="mb-6">
        <input aria-label="Playlist name" defaultValue={pl.name} maxLength={100} className="w-full max-w-lg rounded bg-transparent text-4xl font-bold tracking-tight focus:bg-surface"
          onBlur={async (e) => { const n = e.target.value.trim(); if (!n || n === pl.name) { e.target.value = pl.name; return; } try { await api.renamePlaylist(pl.id, n); setPl({ ...pl, name: n }); useLibrary.setState((s) => ({ playlists: s.playlists.map((p) => (p.id === pl.id ? { ...p, name: n } : p)) })); } catch (x) { setErr((x as Error).message); e.target.value = pl.name; } }} />
        <p className="mt-1 text-dim">Playlist · {items.length} {items.length === 1 ? 'track' : 'tracks'}</p>
        <div className="mt-3 flex gap-2">
          <button disabled={!items.length} onClick={() => playTracks(tracks, 0)} className="rounded-full bg-accent px-6 py-2 font-semibold text-on-accent disabled:opacity-40">Play</button>
          <button onClick={async () => { if (!confirm(`Delete “${pl.name}”? This can’t be undone.`)) return; try { await api.deletePlaylist(pl.id); useLibrary.setState((s) => ({ playlists: s.playlists.filter((p) => p.id !== pl.id) })); nav('/library'); } catch (x) { setErr((x as Error).message); } }} className="rounded-full border border-field px-5 py-2 text-dim hover:text-red-300">Delete</button>
        </div>
      </header>
      <ErrorBanner message={err ?? undefined} />
      {items.length === 0 && <p className="py-8 text-dim">Empty. Use ☰＋ on any track to add it here.</p>}
      <Reorder.Group axis="y" values={items} onReorder={(v) => { latest.current = v; setItems(v); }} aria-label="Playlist tracks" className="space-y-0.5">
        {items.map((it, i) => (
          <Row key={it.itemId} it={it} i={i} n={items.length} isNow={nowId === it.track.id} play={() => playTracks(tracks, i)}
            onDragStart={() => { dragBefore.current = latest.current; }} onDragEnd={() => void persist(dragBefore.current)}
            move={(d) => { const before = items, next = [...items]; [next[i], next[i + d]] = [next[i + d]!, next[i]!]; setItems(next); latest.current = next; void persist(before); }}
            remove={async () => { try { await api.removeFromPlaylist(pl.id, it.itemId); setItems((x) => x.filter((y) => y.itemId !== it.itemId)); useLibrary.setState((s) => ({ playlists: s.playlists.map((p) => (p.id === pl.id ? { ...p, trackCount: Math.max(0, p.trackCount - 1) } : p)) })); } catch (x) { setErr((x as Error).message); } }} />
        ))}
      </Reorder.Group>
    </div>
  );
}

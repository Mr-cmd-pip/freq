import { Reorder, useDragControls } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { toM3U8, toPlaylistJson } from '@freq/shared';
import { useNavigate, useParams } from 'react-router-dom';
import type { Track } from '@freq/shared';
import { api, type UserPlaylist } from '../api';
import { GripVertical, ChevronDown, ChevronUp, Pin, Play, Shuffle, Trash2, X } from 'lucide-react';
import { Empty } from '../components/EmptyState';
import { TrackMenu } from '../components/TrackMenu';
import { Art, ArtistLinks, Badge, ErrorBanner, Spinner } from '../components/ui';
import { fmt } from '../lib';
import { useLibrary } from '../library';
import { currentTrack, usePlayer } from '../player/store';
import { useSession } from '../session';
import { useShell } from '../shellStore';
import { download, exportable, safeName } from '../guest/transfer';

type Item = UserPlaylist['items'][number];

function Row({ it, i, n, onDragStart, onDragEnd, move, remove, play, isNow }: { it: Item; i: number; n: number; onDragStart(): void; onDragEnd(): void; move(d: number): void; remove(): void; play(): void; isNow: boolean }) {
  const controls = useDragControls(), t = it.track;
  return (
    <Reorder.Item value={it} dragListener={false} dragControls={controls} onDragStart={onDragStart} onDragEnd={onDragEnd} className="group flex items-center gap-2 rounded-lg bg-bg px-2 py-2 hover:bg-hover focus-within:bg-hover">
      <span onPointerDown={(e) => controls.start(e)} aria-hidden title="Drag to reorder" className="cursor-grab touch-none select-none px-1 text-faint active:cursor-grabbing"><GripVertical size={16} /></span>
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <button onClick={(e) => { if (e.detail > 0) e.currentTarget.blur(); play(); }} className="flex min-w-0 items-center gap-3 text-left">
          <span className="sr-only">Play </span><Art url={t.artworkUrl} size={40} />
          <span className={`truncate ${isNow ? 'text-accent-ink' : ''}`}>{t.title}</span>
        </button>
        <span className="hidden min-w-0 truncate text-sm text-dim sm:block"><ArtistLinks track={t} /></span>
      </div>
      <Badge track={t} />
      {/* keyboard / screen-reader alternative to dragging */}
      <button onClick={() => move(-1)} disabled={i === 0} aria-label={`Move ${t.title} up`} className="grid size-8 place-items-center rounded text-dim hover:text-ink disabled:opacity-20"><ChevronUp size={16} aria-hidden /></button>
      <button onClick={() => move(1)} disabled={i === n - 1} aria-label={`Move ${t.title} down`} className="grid size-8 place-items-center rounded text-dim hover:text-ink disabled:opacity-20"><ChevronDown size={16} aria-hidden /></button>
      <button onClick={remove} aria-label={`Remove ${t.title} from playlist`} className="grid size-8 place-items-center rounded text-dim hover:text-ink"><X size={16} aria-hidden /></button>
      <TrackMenu track={t} />
      <span className="w-10 text-right font-mono text-xs tabular-nums text-dim">{fmt(t.durationMs / 1000)}</span>
    </Reorder.Item>
  );
}

export default function UserPlaylistPage() {
  const { id = '' } = useParams(), pid = Number(id), nav = useNavigate();
  const ready = useSession((s) => s.ready);
  const [pl, setPl] = useState<{ id: number; name: string } | null>(null), [items, setItems] = useState<Item[]>([]), [err, setErr] = useState<string | null>(null), [loading, setLoading] = useState(true);
  const latest = useRef(items), dragBefore = useRef(items); // latest = order on screen; dragBefore = order when the current drag began
  useEffect(() => { latest.current = items; }, [items]);
  const pinned = useShell((x) => x.pinned.includes(`pl:${pid}`)), togglePin = useShell((x) => x.togglePin);
  const nowId = usePlayer((s) => currentTrack(s)?.id), playTracks = usePlayer((s) => s.playTracks);

  useEffect(() => {
    if (!ready) return;
    let live = true;
    api.userPlaylist(pid).then((p) => { if (live) { setPl({ id: p.id, name: p.name }); setItems(p.items); setLoading(false); } }, (e: Error) => { if (live) { setErr(e.message); setLoading(false); } });
    return () => { live = false; };
  }, [pid, ready]);

  if (!ready) return <Spinner />;
  if (loading) return <Spinner />;
  if (!pl) return <ErrorBanner message={err ?? 'Playlist not found.'} />;

  const persist = async (before: Item[]) => { // save the order currently on screen; roll back and say so if the server refuses
    try { await api.reorderPlaylist(pl.id, latest.current.map((x) => x.itemId)); } catch (e) { setItems(before); setErr(`Couldn’t save the new order: ${(e as Error).message}`); }
  };
  const tracks: Track[] = items.map((x) => x.track), covers = [0, 1, 2, 3].map((i) => tracks[i % Math.max(1, tracks.length)]?.artworkUrl);
  const shuffle = () => { const p = usePlayer.getState(); if (!p.shuffle) p.toggleShuffle(); p.playTracks(tracks, Math.floor(Math.random() * tracks.length)); };
  return (
    <div>
      <header className="mb-6 flex flex-col gap-5 sm:flex-row sm:items-end">
        <div aria-hidden className="grid size-40 shrink-0 grid-cols-2 grid-rows-2 overflow-hidden rounded-xl bg-raised sm:size-52">
          {covers.map((u, i) => <Art key={i} url={u} size="100%" className="!rounded-none" />)}
        </div>
        <div className="min-w-0 flex-1">
          <p className="mb-2 text-xs text-dim">Playlist</p>
        <input aria-label="Playlist name" defaultValue={pl.name} maxLength={100} className="w-full max-w-lg rounded bg-transparent text-4xl font-semibold tracking-tight hover:bg-hover focus:bg-surface"
          onBlur={async (e) => { const n = e.target.value.trim(); if (!n || n === pl.name) { e.target.value = pl.name; return; } try { await api.renamePlaylist(pl.id, n); setPl({ ...pl, name: n }); useLibrary.setState((s) => ({ playlists: s.playlists.map((p) => (p.id === pl.id ? { ...p, name: n } : p)) })); } catch (x) { setErr((x as Error).message); e.target.value = pl.name; } }} />
          <p className="mt-1 text-dim">{items.length} {items.length === 1 ? 'song' : 'songs'} · {Math.max(1, Math.round(items.reduce((n, x) => n + x.track.durationMs, 0) / 60000))} min</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button disabled={!items.length} onClick={() => playTracks(tracks, 0)} className="inline-flex h-11 items-center gap-2 rounded-lg bg-accent px-5 font-semibold text-on-accent disabled:opacity-40"><Play size={16} aria-hidden fill="currentColor" />Play</button>
            <button disabled={!items.length} onClick={() => { const { ok, left } = exportable(tracks); download(`${safeName(pl.name)}.m3u8`, 'audio/x-mpegurl', toM3U8(pl.name, ok)); if (left) setErr(`${left} Spotify or local track${left > 1 ? 's were' : ' was'} left out of the file.`); }} className="inline-flex h-11 items-center gap-2 rounded-lg border border-field px-4 hover:bg-raised disabled:opacity-40">Export M3U8</button>
            <button disabled={!items.length} onClick={() => { const { ok, left } = exportable(tracks); download(`${safeName(pl.name)}.json`, 'application/json', toPlaylistJson(pl.name, ok)); if (left) setErr(`${left} Spotify or local track${left > 1 ? 's were' : ' was'} left out of the file.`); }} className="inline-flex h-11 items-center gap-2 rounded-lg border border-field px-4 hover:bg-raised disabled:opacity-40">Export JSON</button>
            <button onClick={() => togglePin(`pl:${pl.id}`)} aria-pressed={pinned} className="inline-flex h-11 items-center gap-2 rounded-lg border border-field px-4 hover:bg-raised"><Pin size={16} aria-hidden fill={pinned ? 'currentColor' : 'none'} />{pinned ? 'Pinned' : 'Pin'}</button>
            <button disabled={!items.length} onClick={shuffle} className="inline-flex h-11 items-center gap-2 rounded-lg border border-field px-4 hover:bg-raised disabled:opacity-40"><Shuffle size={16} aria-hidden />Shuffle</button>
          <button onClick={async () => { if (!confirm(`Delete “${pl.name}”? This can’t be undone.`)) return; try { await api.deletePlaylist(pl.id); useLibrary.setState((s) => ({ playlists: s.playlists.filter((p) => p.id !== pl.id) })); nav('/library'); } catch (x) { setErr((x as Error).message); } }} className="inline-flex items-center gap-2 rounded-lg border border-field px-4 py-2 text-dim hover:text-ink"><Trash2 size={16} aria-hidden />Delete</button>
          </div>
        </div>
      </header>
      <ErrorBanner message={err ?? undefined} />
      {items.length === 0 && <Empty>This playlist is empty. Use “Add to playlist…” in a track’s More menu to add songs.</Empty>}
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

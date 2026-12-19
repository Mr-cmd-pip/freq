import { Reorder } from 'framer-motion';
import { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, GripVertical, X } from 'lucide-react';
import { fmt } from '../lib';
import { usePlayer } from '../player/store';
import { useLibrary } from '../library';
import { storable } from '../guest/store';
import { SleepTimer } from './SleepTimer';
import { Art } from './ui';

/** The play queue: jump, drag (or use the move buttons) to reorder, remove, clear what's next, crossfade. `popover` floats above the player bar; `inline` fills the full-screen player's side column. */
export function QueuePanel({ variant, onClose }: { variant: 'popover' | 'inline'; onClose?: () => void }) {
  const queue = usePlayer((s) => s.queue), index = usePlayer((s) => s.index), reorder = usePlayer((s) => s.reorder), remove = usePlayer((s) => s.removeFromQueue);
  const play = usePlayer((s) => s.playQueueIndex), clear = usePlayer((s) => s.clearUpcoming), crossfade = usePlayer((s) => s.crossfade), setCrossfade = usePlayer((s) => s.setCrossfade);
  // Escape closes the popover wherever focus is (it can be on <body> after a button it was on disappears).
  useEffect(() => {
    if (!onClose) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  const [saved, setSaved] = useState<string | null>(null), lib = useLibrary(), [timer, setTimer] = useState(false);
  const saveAll = async () => {
    const tracks = queue.map((q) => q.track).filter(storable);
    if (!tracks.length) { setSaved('Nothing here can be saved to a playlist (Spotify and local files can’t).'); return; }
    const p = await lib.createPlaylist(`Queue ${new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`);
    if (!p) return;
    for (const t of tracks) await lib.addToPlaylist(p.id, t);
    setSaved(`Saved ${tracks.length} track${tracks.length === 1 ? '' : 's'} as “${p.name}”${tracks.length < queue.length ? ` (${queue.length - tracks.length} left out)` : ''}.`);
  };
  const move = (i: number, d: number) => { const q = [...queue], [x] = q.splice(i, 1); q.splice(i + d, 0, x!); reorder(q); };
  const shell = variant === 'popover'
    ? 'fixed bottom-[calc(9rem+env(safe-area-inset-bottom))] right-2 z-40 flex max-h-[60vh] w-[min(24rem,calc(100vw-1rem))] flex-col rounded-xl border border-line bg-surface shadow-2xl md:bottom-24'
    : 'flex h-full min-h-0 w-full flex-col';
  const Tag = variant === 'popover' ? 'aside' : 'section';
  return (
    <Tag aria-label="Queue" className={shell}>
      <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-2">
        <h2 className="font-display font-semibold">Queue <span className="font-mono text-xs font-normal text-dim">{queue.length}</span></h2>
        <span className="flex items-center gap-1">
          {!!queue.length && <button onClick={() => void saveAll()} className="rounded px-2 py-1 text-xs text-dim hover:bg-raised hover:text-ink">Save as playlist</button>}
          {index < queue.length - 1 && <button onClick={clear} className="rounded px-2 py-1 text-xs text-dim hover:bg-raised hover:text-ink">Clear up next</button>}
          {onClose && <button onClick={onClose} aria-label="Close queue" className="grid size-8 place-items-center rounded-full text-dim hover:bg-raised hover:text-ink"><X size={16} aria-hidden /></button>}
        </span>
      </div>
      <label className="flex items-center gap-2 border-b border-line px-4 py-2 text-xs text-dim">Crossfade
        <input type="range" min={0} max={12} step={1} value={crossfade} onChange={(e) => setCrossfade(Number(e.target.value))} aria-label="Crossfade seconds" className="flex-1 accent-[var(--color-accent)]" />
        <span className="w-8 text-right font-mono">{crossfade ? `${crossfade}s` : 'off'}</span></label>
      {saved && <p role="status" className="border-b border-line px-4 py-2 text-xs">{saved}</p>}
      <div className="border-b border-line px-4 py-2 text-xs text-dim"><button aria-expanded={timer} onClick={() => setTimer(!timer)} className="hover:text-ink">Sleep timer</button>{timer && <div className="mt-2"><SleepTimer /></div>}</div>
      {!queue.length && <p className="px-4 py-6 text-sm text-dim">The queue is empty. Add tracks with the + button on any row.</p>}
      <Reorder.Group axis="y" values={queue} onReorder={reorder} className="min-h-0 flex-1 overflow-y-auto p-2">
        {queue.map((q, i) => (
          <Reorder.Item key={q.qid} value={q} className={`group flex items-center gap-2 rounded-lg px-1 py-1.5 hover:bg-raised ${i < index ? 'opacity-60' : ''}`}>
            <GripVertical size={16} aria-hidden className="shrink-0 cursor-grab text-faint active:cursor-grabbing" />
            <button onClick={() => play(i)} aria-current={i === index} className="flex min-w-0 flex-1 items-center gap-3 text-left">
              <Art url={q.track.artworkUrl} size={36} />
              <span className="min-w-0 flex-1"><span className={`block truncate text-sm ${i === index ? 'font-semibold text-accent-ink' : ''}`}>{q.track.title}</span><span className="block truncate text-xs text-dim">{q.track.artists.map((a) => a.name).join(', ')}</span></span>
              <span className="font-mono text-xs text-dim">{fmt(q.track.durationMs / 1000)}</span>
            </button>
            <span className="flex shrink-0 [@media(hover:hover)]:opacity-0 group-hover:opacity-100 focus-within:!opacity-100">
              <button disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move ${q.track.title} up`} className="grid size-7 place-items-center rounded text-dim hover:text-ink disabled:opacity-30"><ChevronUp size={16} aria-hidden /></button>
              <button disabled={i === queue.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${q.track.title} down`} className="grid size-7 place-items-center rounded text-dim hover:text-ink disabled:opacity-30"><ChevronDown size={16} aria-hidden /></button>
              <button onClick={() => remove(q.qid)} aria-label={`Remove ${q.track.title}`} className="grid size-7 place-items-center rounded text-dim hover:text-ink"><X size={16} aria-hidden /></button>
            </span>
          </Reorder.Item>
        ))}
      </Reorder.Group>
    </Tag>
  );
}

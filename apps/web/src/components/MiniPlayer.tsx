import { useEffect, useRef, useState } from 'react';
import { motion, Reorder } from 'framer-motion';
import { useArtworkColors } from './ArtBackdrop';
import { IconLyrics, IconNext, IconPause, IconPlay, IconPrev, IconQueue, IconRepeat, IconShuffle } from './icons';
import { fmt } from '../lib';
import { playbackClock } from '../player/clockLoop';
import { currentTrack, usePlayer } from '../player/store';
import { useShell } from '../shellStore';
import { useUi } from '../player/ui';
import { Art, ArtistLinks } from './ui';

export function Seek() {
  const dur = usePlayer((s) => s.durationSec), seek = usePlayer((s) => s.seek);
  const fill = useRef<HTMLDivElement>(null), label = useRef<HTMLSpanElement>(null), input = useRef<HTMLInputElement>(null);
  useEffect(() => playbackClock.subscribe((t) => {
    if (fill.current && dur) fill.current.style.transform = `scaleX(${Math.min(1, t / dur)})`;
    if (label.current) label.current.textContent = fmt(t);
    if (input.current && document.activeElement !== input.current) input.current.value = String(t);
  }), [dur]);
  return (
    <div className="flex w-full items-center gap-2 text-xs tabular-nums text-dim">
      <span ref={label} className="w-9 text-right">0:00</span>
      <div className="relative h-1.5 flex-1 rounded-full bg-line">
        <div ref={fill} className="absolute inset-0 origin-left rounded-full bg-accent" style={{ transform: 'scaleX(0)' }} />
        <input ref={input} type="range" min={0} max={dur || 1} step={0.1} defaultValue={0} aria-label="Seek" onChange={(e) => seek(Number(e.target.value))}
          className="absolute -inset-y-2 inset-x-0 w-full cursor-pointer opacity-0" />
      </div>
      <span className="w-9 font-mono text-xs tabular-nums">{fmt(dur)}</span>
    </div>
  );
}

export const Btn = ({ label, on, onClick, children, active }: { label: string; on?: boolean; onClick: () => void; children: React.ReactNode; active?: boolean }) => (
  <button onClick={onClick} aria-label={label} aria-pressed={on} className={`grid h-9 w-9 place-items-center rounded-full text-lg hover:bg-raised ${active ? 'text-accent-ink' : 'text-ink'}`}>{children}</button>
);

/** Transport controls shown inside the full-screen lyrics view on small screens (the mini-player is hidden beneath it). */
export function MobileControls() {
  const s = usePlayer();
  return (
    <div className="relative z-10 border-t border-line px-5 pb-5 pt-3 lg:hidden">
      <Seek />
      <div className="mt-1 flex items-center justify-center gap-2">
        <Btn label="Previous track" onClick={s.prev}><IconPrev /></Btn>
        <button onClick={s.togglePlay} aria-label={s.status === 'playing' ? 'Pause playback' : 'Resume playback'} className="grid h-12 w-12 place-items-center rounded-full bg-ink text-bg">{s.status === 'playing' ? <IconPause /> : <IconPlay />}</button>
        <Btn label="Next track" onClick={() => s.next()}><IconNext /></Btn>
      </div>
    </div>
  );
}

export function MiniPlayer() {
  const s = usePlayer(), t = currentTrack(s);
  const [queueOpen, setQueueOpen] = useState(false), collapsed = useShell((x) => x.collapsed);
  const lyricsOpen = useUi((x) => x.lyricsOpen), toggleLyrics = useUi((x) => x.toggleLyrics), expanded = useUi((x) => x.expanded), setExpanded = useUi((x) => x.setExpanded);
  const [ca, cb] = useArtworkColors(t?.artworkUrl, t?.id ?? '');
  if (!t) return null;
  const playing = s.status === 'playing';
  return (
    <>
      <footer aria-label="Player" style={{ '--sb': `${collapsed ? 72 : 248}px` } as React.CSSProperties} className="fixed inset-x-0 bottom-14 z-30 border-t border-line bg-surface md:bottom-0 md:left-[var(--sb)] md:transition-[left] md:duration-250">
        <i aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px" style={{ background: `linear-gradient(90deg, transparent, ${ca}, ${cb}, transparent)` }} />
        {s.notice && <p role="status" className="bg-warn-bg px-4 py-1 text-center text-xs text-warn-ink">{s.notice}</p>}
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-3 py-2">
          {expanded ? <div className="h-12 w-12 shrink-0" /> : <motion.button layoutId="np-art" onClick={() => setExpanded(true)} aria-label="Expand player" className="shrink-0 rounded-md"><Art url={t.artworkUrl} size={48} /></motion.button>}
          <div className="min-w-0 flex-1 md:flex-none md:w-56">
            <button onClick={() => setExpanded(true)} className="block max-w-full truncate text-left text-sm font-medium hover:underline">{t.title}</button>
            <p className="truncate text-xs text-dim"><ArtistLinks track={t} /></p>
          </div>
          <div className="flex flex-col items-center gap-1 md:flex-1">
            <div className="flex items-center">
              <Btn label="Shuffle" on={s.shuffle} active={s.shuffle} onClick={s.toggleShuffle}><IconShuffle /></Btn>
              <Btn label="Previous" onClick={s.prev}><IconPrev /></Btn>
              <button onClick={s.togglePlay} aria-label={playing ? 'Pause' : 'Play'} className="mx-1 grid h-10 w-10 place-items-center rounded-full bg-ink text-bg">{s.status === 'loading' ? '…' : playing ? <IconPause size={18} /> : <IconPlay size={18} />}</button>
              <Btn label="Next" onClick={() => s.next()}><IconNext /></Btn>
              <Btn label={`Repeat: ${s.repeat}`} active={s.repeat !== 'off'} onClick={s.cycleRepeat}><IconRepeat one={s.repeat === 'one'} /></Btn>
            </div>
            <div className="hidden w-full max-w-xl md:block"><Seek /></div>
          </div>
          <div className="hidden items-center gap-2 md:flex">
            <label className="flex items-center gap-2 text-xs text-dim">Vol
              <input type="range" role="slider" min={0} max={1} step={0.01} value={s.volume} aria-label="Volume" onChange={(e) => s.setVolume(Number(e.target.value))} className="w-24 accent-[var(--color-accent)]" /></label>
          </div>
          <Btn label="Lyrics" on={lyricsOpen} active={lyricsOpen} onClick={toggleLyrics}><IconLyrics /></Btn>
          <Btn label="Queue" on={queueOpen} active={queueOpen} onClick={() => setQueueOpen((o) => !o)}><IconQueue /></Btn>
        </div>
        <div className="px-3 pb-1 md:hidden"><Seek /></div>
      </footer>
      {queueOpen && <QueuePanel onClose={() => setQueueOpen(false)} />}
    </>
  );
}

function QueuePanel({ onClose }: { onClose: () => void }) {
  const { queue, index, reorder, removeFromQueue, playQueueIndex, crossfade, setCrossfade } = usePlayer();
  return (
    <aside aria-label="Queue" className="fixed bottom-36 right-2 z-40 flex max-h-[60vh] w-[min(24rem,calc(100vw-1rem))] flex-col rounded-xl border border-line bg-surface shadow-2xl md:bottom-24">
      <div className="flex items-center justify-between border-b border-line px-4 py-2">
        <h2 className="font-semibold">Queue</h2>
        <button onClick={onClose} aria-label="Close queue" className="px-2 text-dim hover:text-ink">✕</button>
      </div>
      <label className="flex items-center gap-2 border-b border-line px-4 py-2 text-xs text-dim">Crossfade
        <input type="range" min={0} max={12} step={1} value={crossfade} onChange={(e) => setCrossfade(Number(e.target.value))} aria-label="Crossfade seconds" className="flex-1 accent-[var(--color-accent)]" />
        <span className="w-8 text-right">{crossfade ? `${crossfade}s` : 'off'}</span></label>
      <Reorder.Group axis="y" values={queue} onReorder={reorder} className="min-h-0 flex-1 overflow-y-auto p-2">
        {queue.map((q, i) => (
          <Reorder.Item key={q.qid} value={q} className="flex cursor-grab items-center gap-2 rounded-md px-2 py-1.5 hover:bg-raised active:cursor-grabbing">
            <span aria-hidden className="text-dim">⋮⋮</span>
            <button onClick={() => playQueueIndex(i)} className={`min-w-0 flex-1 truncate text-left text-sm ${i === index ? 'text-accent-ink' : ''}`} aria-current={i === index}>{q.track.title}<span className="text-dim"> — {q.track.artists[0]?.name}</span></button>
            <button onClick={() => removeFromQueue(q.qid)} aria-label={`Remove ${q.track.title}`} className="px-1 text-dim hover:text-ink">✕</button>
          </Reorder.Item>
        ))}
      </Reorder.Group>
    </aside>
  );
}

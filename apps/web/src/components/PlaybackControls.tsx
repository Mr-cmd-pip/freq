import type { Track } from '@freq/shared';
import { AnimatePresence, motion } from 'framer-motion';
import { Loader2, Volume1, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { fmt } from '../lib';
import { playbackClock } from '../player/clockLoop';
import { usePlayer } from '../player/store';
import { IconNext, IconPause, IconPlay, IconPrev, IconRepeat, IconShuffle } from './icons';
import { Badge } from './ui';

/** Round icon button used across player surfaces (40 px: comfortable on touch). */
export const Btn = ({ label, on, onClick, children, active, className = '' }: { label: string; on?: boolean; onClick: () => void; children: React.ReactNode; active?: boolean; className?: string }) => (
  <button onClick={onClick} aria-label={label} aria-pressed={on} className={`grid size-10 place-items-center rounded-full hover:bg-raised ${active ? 'text-accent-ink' : 'text-ink'} ${className}`}>{children}</button>
);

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
      <span ref={label} className="w-9 text-right font-mono">0:00</span>
      <div className="relative h-1.5 flex-1 rounded-full bg-line">
        <div ref={fill} className="absolute inset-0 origin-left rounded-full bg-accent" style={{ transform: 'scaleX(0)' }} />
        <input ref={input} type="range" min={0} max={dur || 1} step={0.1} defaultValue={0} aria-label="Seek" onChange={(e) => seek(Number(e.target.value))}
          className="absolute -inset-y-3 inset-x-0 w-full cursor-pointer opacity-0" />
      </div>
      <span className="w-9 font-mono text-xs tabular-nums">{fmt(dur)}</span>
    </div>
  );
}

/** Play / pause with a short icon cross-fade; shows a spinner while the track is loading. `labels` = [play, pause]. */
export function PlayPause({ size = 40, iconSize = 18, labels = ['Play', 'Pause'] }: { size?: number; iconSize?: number; labels?: [string, string] }) {
  const status = usePlayer((s) => s.status), toggle = usePlayer((s) => s.togglePlay), playing = status === 'playing', loading = status === 'loading';
  const state = loading ? 'loading' : playing ? 'pause' : 'play';
  return (
    <button onClick={toggle} aria-label={playing ? labels[1] : labels[0]} aria-busy={loading} style={{ width: size, height: size }} className="grid shrink-0 place-items-center rounded-full bg-ink text-bg transition-transform duration-150 active:scale-95">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span key={state} className="grid place-items-center" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0 }} transition={{ duration: 0.12 }}>
          {loading ? <Loader2 size={iconSize} className="animate-spin" aria-hidden /> : playing ? <IconPause size={iconSize} /> : <IconPlay size={iconSize} />}
        </motion.span>
      </AnimatePresence>
    </button>
  );
}

/** Shuffle · previous · play/pause · next · repeat. `full={false}` is the phone mini-player (play/pause and next only; the rest live in the full-screen player). */
export function Transport({ size = 'md', full = true, labels }: { size?: 'md' | 'lg'; full?: boolean; labels?: [string, string] }) {
  const shuffle = usePlayer((s) => s.shuffle), repeat = usePlayer((s) => s.repeat), toggleShuffle = usePlayer((s) => s.toggleShuffle), cycleRepeat = usePlayer((s) => s.cycleRepeat), prev = usePlayer((s) => s.prev), next = usePlayer((s) => s.next);
  const lg = size === 'lg', hide = full ? '' : 'max-md:hidden';
  return (
    <div className={`flex items-center ${lg ? 'justify-center gap-1' : ''}`}>
      <Btn label="Shuffle" on={shuffle} active={shuffle} onClick={toggleShuffle} className={hide}><IconShuffle /></Btn>
      <Btn label="Previous" onClick={prev} className={hide}><IconPrev /></Btn>
      <span className={lg ? 'mx-2' : 'mx-1'}><PlayPause size={lg ? 64 : 40} iconSize={lg ? 26 : 18} labels={labels} /></span>
      <Btn label="Next" onClick={() => next()}><IconNext /></Btn>
      <Btn label={`Repeat: ${repeat}`} active={repeat !== 'off'} onClick={cycleRepeat} className={hide}><IconRepeat one={repeat === 'one'} /></Btn>
    </div>
  );
}

/** Mute toggle + volume slider. */
export function Volume({ slider = true }: { slider?: boolean }) {
  const v = usePlayer((s) => s.volume), set = usePlayer((s) => s.setVolume), mute = usePlayer((s) => s.toggleMute);
  const I = v === 0 ? VolumeX : v < 0.5 ? Volume1 : Volume2;
  return (
    <div className="flex items-center gap-1">
      <Btn label={v === 0 ? 'Unmute' : 'Mute'} onClick={mute}><I size={20} strokeWidth={1.75} aria-hidden /></Btn>
      {slider && <input type="range" role="slider" min={0} max={1} step={0.01} value={v} aria-label="Volume" onChange={(e) => set(Number(e.target.value))} className="w-24 accent-[var(--color-accent)]" />}
    </div>
  );
}

/** Says so when the current track is not a plain full-length stream (Spotify needs Premium; some tracks cannot be played at all). */
export function Availability({ track }: { track: Track }) {
  return track.playback.kind === 'full' ? null : <Badge track={track} />;
}

import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import type { Track } from '@freq/shared';
import { playbackClock } from '../player/clockLoop';
import { currentTrack, usePlayer } from '../player/store';
import { useUi } from '../player/ui';
import { ArtBackdrop, useArtworkColors } from './ArtBackdrop';
import { LogoMark } from './Logo';
import { Btn, Seek } from './MiniPlayer';
import { Art, ArtistLinks } from './ui';

const IDLE_MS = 3000;

/** True after `ms` without pointer / key / touch / focus activity (only while `enabled`). */
function useIdle(ms: number, enabled: boolean) {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let t = setTimeout(() => setIdle(true), ms);
    const wake = () => { setIdle(false); clearTimeout(t); t = setTimeout(() => setIdle(true), ms); };
    const events = ['pointermove', 'pointerdown', 'keydown', 'focusin', 'touchstart'] as const;
    events.forEach((e) => window.addEventListener(e, wake, { passive: true }));
    return () => { clearTimeout(t); events.forEach((e) => window.removeEventListener(e, wake)); setIdle(false); };
  }, [ms, enabled]);
  return enabled && idle;
}

/** A hairline progress bar that stays visible when everything else fades out. */
function ThinProgress() {
  const dur = usePlayer((s) => s.durationSec), fill = useRef<HTMLDivElement>(null);
  useEffect(() => playbackClock.subscribe((t) => { if (fill.current && dur) fill.current.style.transform = `scaleX(${Math.min(1, t / dur)})`; }), [dur]);
  return <div aria-hidden className="h-0.5 w-full overflow-hidden rounded-full bg-white/15"><div ref={fill} className="h-full origin-left bg-white/80" style={{ transform: 'scaleX(0)' }} /></div>;
}

function Cover({ t }: { t: Track }) {
  const [a, b] = useArtworkColors(t.artworkUrl, t.id);
  return (
    <motion.div layoutId="np-art" className="aspect-square w-[min(78vw,44vh)] shrink-0 overflow-hidden rounded-xl shadow-2xl shadow-black/50 lg:w-[min(36vw,62vh)]">
      {t.artworkUrl
        ? <Art url={t.artworkUrl} size="100%" className="!rounded-none" />
        : <div aria-hidden className="grid h-full w-full place-items-center text-white/80" style={{ background: `linear-gradient(135deg, ${a}, ${b})` }}><LogoMark size={96} /></div>}
    </motion.div>
  );
}

function Overlay({ t }: { t: Track }) {
  const s = usePlayer(), { focus, setFocus, setExpanded, setLyrics } = useUi();
  const idle = useIdle(IDLE_MS, focus), hidden = focus && idle;
  const root = useRef<HTMLDivElement>(null), closeBtn = useRef<HTMLButtonElement>(null), askedFs = useRef(false);
  const next = s.queue[s.index + 1]?.track;

  // Dialog focus management: move focus in, keep it inside, give it back on close.
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    closeBtn.current?.focus();
    // the mini-player's expand button is swapped out while we're open, so look it up again on the way out
    return () => { (prev?.isConnected ? prev : document.querySelector<HTMLElement>('[aria-label="Expand player"]'))?.focus(); };
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); if (useUi.getState().focus) setFocus(false); else setExpanded(false); return; }
      if (e.key !== 'Tab' || !root.current) return;
      const f = [...root.current.querySelectorAll<HTMLElement>('button, a[href], input, [tabindex]:not([tabindex="-1"])')].filter((x) => !x.hasAttribute('disabled'));
      if (!f.length) return;
      const first = f[0]!, last = f[f.length - 1]!;
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  }, [setExpanded, setFocus]);

  // Distraction-free also asks the browser for real full-screen (best effort); leaving full-screen with Esc leaves the mode too.
  useEffect(() => {
    if (focus && !document.fullscreenElement) document.documentElement.requestFullscreen?.().then(() => { askedFs.current = true; }, () => {});
    if (!focus && askedFs.current && document.fullscreenElement) { askedFs.current = false; void document.exitFullscreen(); }
  }, [focus]);
  useEffect(() => {
    const onFs = () => { if (!document.fullscreenElement && askedFs.current) { askedFs.current = false; useUi.getState().setFocus(false); } };
    document.addEventListener('fullscreenchange', onFs);
    return () => { document.removeEventListener('fullscreenchange', onFs); if (askedFs.current && document.fullscreenElement) { askedFs.current = false; void document.exitFullscreen(); } };
  }, []);

  // visibility is transitioned too, so hidden controls also leave the tab order and the accessibility tree
  const fade = `transition-[opacity,visibility] duration-500 ${hidden ? 'invisible opacity-0' : ''}`;
  const playing = s.status === 'playing';
  return (
    <motion.div ref={root} role="dialog" aria-modal="true" aria-label="Now playing" data-focus={focus} data-idle={hidden}
      className={`fixed inset-0 z-50 overflow-y-auto bg-bg text-white ${hidden ? 'cursor-none' : ''}`}
      initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 40 }} transition={{ duration: 0.35, ease: [0.2, 0.8, 0.2, 1] }}>
      <ArtBackdrop url={t.artworkUrl} seed={t.id} />
      <div className="relative z-10 mx-auto flex min-h-full max-w-6xl flex-col px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))]">
        <header className={`flex items-center justify-between py-2 ${fade}`}>
          <button ref={closeBtn} onClick={() => setExpanded(false)} aria-label="Close player" className="grid h-10 w-10 place-items-center rounded-full text-xl hover:bg-white/10">⌄</button>
          <span className="text-sm text-white/80">Now playing</span>
          <button onClick={() => setFocus(!focus)} aria-pressed={focus} className={`rounded-full border px-3 py-1.5 text-sm hover:bg-white/10 ${focus ? 'border-white bg-white/15' : 'border-white/40'}`}>Focus mode</button>
        </header>

        <div className="flex flex-1 flex-col items-center justify-center gap-8 py-4 lg:flex-row lg:gap-16">
          <Cover t={t} />
          <section className="w-full max-w-md lg:max-w-lg">
            <h2 className="font-display text-3xl font-extrabold leading-tight tracking-tight lg:text-4xl">{t.title}</h2>
            <p className="mt-1 text-lg text-white/80"><ArtistLinks track={t} /></p>
            {s.notice && <p role="status" className="mt-3 text-sm text-amber-200">{s.notice}</p>}
            <div className={`mt-8 ${fade}`}>
              <Seek />
              <div className="mt-3 flex items-center justify-center gap-1">
                <Btn label="Shuffle" on={s.shuffle} active={s.shuffle} onClick={s.toggleShuffle}>⇄</Btn>
                <Btn label="Previous" onClick={s.prev}>⏮</Btn>
                <button onClick={s.togglePlay} aria-label={playing ? 'Pause' : 'Play'} className="mx-2 grid h-16 w-16 place-items-center rounded-full bg-white text-xl text-black">{s.status === 'loading' ? '…' : playing ? '❚❚' : '▶'}</button>
                <Btn label="Next" onClick={() => s.next()}>⏭</Btn>
                <Btn label={`Repeat: ${s.repeat}`} active={s.repeat !== 'off'} onClick={s.cycleRepeat}>{s.repeat === 'one' ? '↻1' : '↻'}</Btn>
              </div>
              <div className="mt-4 flex items-center justify-between text-sm text-white/80">
                <button onClick={() => { setExpanded(false); setLyrics(true); }} className="rounded-full border border-white/40 px-3 py-1.5 hover:bg-white/10">Lyrics</button>
                <label className="hidden items-center gap-2 lg:flex">Vol
                  <input type="range" min={0} max={1} step={0.01} value={s.volume} aria-label="Volume" onChange={(e) => s.setVolume(Number(e.target.value))} className="w-28 accent-white" /></label>
              </div>
              {next && <p className="mt-4 truncate text-sm text-white/70">Up next: {next.title} · {next.artists.map((a) => a.name).join(', ')}</p>}
            </div>
          </section>
        </div>
        {hidden && <div className="absolute inset-x-6 bottom-[max(1.5rem,env(safe-area-inset-bottom))]"><ThinProgress /></div>}   {/* pinned, so nothing shifts when the controls fade */}
        <p role="status" className="sr-only">{focus ? 'Focus mode on. Move the pointer or press a key to show the controls. Escape exits.' : ''}</p>
      </div>
    </motion.div>
  );
}

export function NowPlaying() {
  const expanded = useUi((u) => u.expanded), setExpanded = useUi((u) => u.setExpanded);
  const t = usePlayer(currentTrack);
  useEffect(() => { if (expanded && !t) setExpanded(false); }, [expanded, t, setExpanded]);
  return <AnimatePresence>{expanded && t && <Overlay key="np" t={t} />}</AnimatePresence>;
}

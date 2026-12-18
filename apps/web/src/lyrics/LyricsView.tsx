import { activeIndices, buildTimeline, currentIndex, lineText, wordProgress, type Lyrics, type TimelineItem } from '@freq/shared';
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { playbackClock } from '../player/clockLoop';
import { useAppearance } from './appearance';

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches || useAppearance.getState().motion === 'reduce';
const MANUAL_IDLE_MS = 3000;
const dev = import.meta.env.DEV || import.meta.env.MODE === 'e2e';

interface LineProps { item: TimelineItem; i: number; onSeek(t: number): void }
const Line = memo(function Line({ item, i, onSeek }: LineProps) {
  useEffect(() => { // test instrumentation: counts commits of Line (should not grow while playing)
    const f = (window as unknown as { __freq?: { lineRenders?: number } }).__freq;
    if (dev && f) f.lineRenders = (f.lineRenders ?? 0) + 1;
  });
  if (item.kind === 'gap') return <div className="ly-gap" data-i={i} data-s="future" style={{ '--i': i } as React.CSSProperties} aria-hidden><span /><span /><span /></div>;
  const { line } = item;
  return (
    <div className="ly-line" data-i={i} data-s="future" data-agent={line.agent} data-bg={line.isBackground} style={{ '--i': i } as React.CSSProperties}
      role="button" tabIndex={0} aria-label={lineText(line)} onClick={() => onSeek(line.start)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSeek(line.start); } }}>
      {line.words.map((w, k) => <span key={k} className="ly-w" aria-hidden>{w.text}</span>)}
    </div>
  );
});

export function LyricsView({ lyrics, offset, onSeek }: { lyrics: Lyrics; offset: number; onSeek(sec: number): void }) {
  if (lyrics.type === 'static') {
    return (
      <div className="ly-scroll" tabIndex={0} aria-label="Lyrics">
        <div className="ly-static">{lyrics.lines.map((l, i) => (l.words.length ? <p key={i}>{lineText(l)}</p> : <br key={i} />))}</div>
      </div>
    );
  }
  return <Synced lyrics={lyrics} offset={offset} onSeek={onSeek} />;
}

function Synced({ lyrics, offset, onSeek }: { lyrics: Lyrics; offset: number; onSeek(sec: number): void }) {
  const items = useMemo(() => buildTimeline(lyrics.lines), [lyrics]);
  const root = useRef<HTMLDivElement>(null), list = useRef<HTMLDivElement>(null);
  const offsetRef = useRef(offset);
  const manual = useRef(false), idleTimer = useRef<number>(0);
  const [manualUi, setManualUi] = useState(false), autoOff = useAppearance((a) => a.autoScroll === 'off');
  const geom = useRef({ tops: [] as number[], H: 0, max: 0 });
  const forceSnap = useRef(true), resync = useRef(false);   // resync: the spring's position is stale (the user scrolled while the loop was idle)

  useEffect(() => { offsetRef.current = offset; }, [offset]);
  // clicking a line seeks to the *source* time: playback time + offset = lyric time
  const seekTo = useCallback((lyricT: number) => { onSeek(Math.max(0, lyricT - offsetRef.current)); resume(); }, [onSeek]);

  function resume() { window.clearTimeout(idleTimer.current); manual.current = false; setManualUi(false); resync.current = true; playbackClock.wake(); }   // the clock loop may have idled while paused
  function userScrolled() {
    manual.current = true; setManualUi(true);
    window.clearTimeout(idleTimer.current);
    if (useAppearance.getState().autoScroll === 'follow') idleTimer.current = window.setTimeout(resume, MANUAL_IDLE_MS);   // 'hold': stay put until Jump to current
  }

  // Precompute line offsets once per layout (not per frame).
  useLayoutEffect(() => {
    const measure = () => {
      const r = root.current, l = list.current; if (!r || !l) return;
      const els = l.querySelectorAll<HTMLElement>('[data-i]');
      geom.current = { tops: Array.from(els, (e) => e.offsetTop), H: r.clientHeight, max: r.scrollHeight - r.clientHeight };
      forceSnap.current = true; playbackClock.wake();   // re-anchor even if playback is paused and the loop had idled
    };
    measure();
    // Offsets go stale when text reflows without the scroller itself resizing (the lyric font arriving late, wrapping changing): watch the list too and re-measure once fonts are ready.
    const ro = new ResizeObserver(measure); ro.observe(root.current!); ro.observe(list.current!);
    let live = true; void document.fonts?.ready.then(() => { if (live) measure(); });
    return () => { live = false; ro.disconnect(); };
  }, [items]);

  useEffect(() => {
    const r = root.current!, l = list.current!;
    const els = Array.from(l.querySelectorAll<HTMLElement>('[data-i]'));
    const words = els.map((e) => Array.from(e.querySelectorAll<HTMLElement>('.ly-w')));
    const lastP = words.map((ws) => new Float32Array(ws.length).fill(-1));
    let cur = -2, key = '', live: number[] = [], pos = r.scrollTop, vel = 0, last = performance.now();

    const tick = () => {
      const now = performance.now();
      const t = playbackClock.now() + offsetRef.current;
      const c = currentIndex(items, t), act = activeIndices(items, t);

      const k = `${c}|${act.join(',')}`;
      if (k !== key) { // something changed: restyle lines (cheap: n attribute writes, only on change)
        key = k;
        if (c !== cur) { l.style.setProperty('--a', String(c)); cur = c; }
        const actSet = new Set(act);
        for (let i = 0; i < els.length; i++) els[i]!.dataset.s = actSet.has(i) || i === c ? 'active' : i < c ? 'past' : 'future';
        for (const i of live) if (!actSet.has(i) && i !== c) { words[i]!.forEach((w) => w.style.removeProperty('--p')); lastP[i]!.fill(-1); }
        live = [...new Set([...act, c])].filter((i) => i >= 0);
      }
      // per-frame work: only the words of the live lines
      for (const i of live) {
        const it = items[i]!;
        if (it.kind === 'gap') { const p = Math.min(1, Math.max(0, (t - it.start) / (it.end - it.start || 1))); if (Math.abs(p - lastP[i]![0]!) > 0.004) { els[i]!.style.setProperty('--p', p.toFixed(3)); lastP[i]![0] = p; } continue; }
        const ws = words[i]!, lp = lastP[i]!;
        for (let w = 0; w < ws.length; w++) {
          const p = wordProgress(it.line.words[w]!, t);
          if (Math.abs(p - lp[w]!) > 0.004 || (p !== lp[w] && (p === 0 || p === 1))) { ws[w]!.style.setProperty('--p', p.toFixed(3)); lp[w] = p; }
        }
      }

      // spring auto-scroll: active line ~1/3 from the top
      const g = geom.current, dt = Math.min(0.032, (now - last) / 1000); last = now;
      if ((manual.current || useAppearance.getState().autoScroll === 'off') && !forceSnap.current) { pos = r.scrollTop; vel = 0; return; }
      if (resync.current) { pos = r.scrollTop; vel = 0; resync.current = false; }
      const target = c < 0 || g.tops[c] === undefined ? 0 : Math.min(Math.max(0, g.tops[c]! - g.H / 3), g.max);
      if (forceSnap.current || reduced()) { pos = target; vel = 0; forceSnap.current = false; r.scrollTop = pos; return; }
      if (Math.abs(target - pos) < 0.4 && Math.abs(vel) < 0.4) { if (pos !== target) { pos = target; r.scrollTop = pos; } return; }
      vel += (170 * (target - pos) - 26 * vel) * dt; pos += vel * dt; r.scrollTop = pos;
    };
    // dev/e2e only: record our own per-frame JS time (independent of machine load, unlike frame intervals)
    const unsub = playbackClock.subscribe(dev ? () => {
      const a = performance.now(); tick();
      const f = (window as unknown as { __freq?: { frameCost?: number[] } }).__freq;
      if (f) (f.frameCost ??= []).push(performance.now() - a);
    } : tick);
    return () => { unsub(); window.clearTimeout(idleTimer.current); };
  }, [items]);

  return (
    <div className="relative min-h-0 flex-1">
      <div ref={root} className="ly-scroll" aria-label="Lyrics" onWheel={userScrolled} onTouchMove={userScrolled}
        onPointerDown={(e) => { if (e.target === e.currentTarget) userScrolled(); }}
        onKeyDown={(e) => { if (['PageUp', 'PageDown', 'Home', 'End'].includes(e.key)) userScrolled(); }}>
        <div ref={list} className="ly-list" style={{ '--a': -1 } as React.CSSProperties}>
          <div className="ly-spacer-top" aria-hidden />
          {items.map((it, i) => <Line key={i} item={it} i={i} onSeek={seekTo} />)}
          <div className="ly-spacer-bottom" aria-hidden />
        </div>
      </div>
      {(manualUi || autoOff) && <button onClick={() => { resume(); forceSnap.current = autoOff; }} className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-white/90 px-4 py-1.5 text-sm font-medium text-black shadow-lg">Jump to current</button>}
    </div>
  );
}

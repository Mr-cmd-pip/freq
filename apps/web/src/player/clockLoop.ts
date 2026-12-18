import { PlaybackClock } from './clock';

type Source = () => { time: number; playing: boolean };
const clock = new PlaybackClock();
const subs = new Set<(t: number) => void>();
let source: Source = () => ({ time: 0, playing: false });
let raf = 0;
let last = 0;
let lastTime = NaN, calmSince = 0;
/** Paused and unmoved for this long (a seek's spring needs ~1 s to settle) ⇒ stop requesting frames until something wakes the loop. */
const IDLE_AFTER_MS = 1500;

function frame(now: number) {
  const s = source();
  clock.sample(s.time, s.playing, now);
  last = clock.read(now);
  subs.forEach((cb) => cb(last));
  if (s.playing || s.time !== lastTime) calmSince = now;
  lastTime = s.time;
  raf = subs.size && now - calmSince < IDLE_AFTER_MS ? requestAnimationFrame(frame) : 0;   // nothing playing and nothing moving: no frames, no work
}

/** The single clock the lyrics view consumes. One rAF loop, runs only while someone is subscribed. */
export const playbackClock = {
  setSource(s: Source) { source = s; },
  getSource: () => source,
  /** Current interpolated playback time in seconds. */
  now: () => (raf ? last : source().time),   // idle ⇒ read the source directly (it is not moving)
  /** Restart the loop after it idled (a seek, play/pause, a new subscriber). Cheap no-op while running. */
  wake() { if (subs.size && !raf) { calmSince = performance.now(); raf = requestAnimationFrame(frame); } },
  subscribe(cb: (t: number) => void) {
    subs.add(cb);
    playbackClock.wake();
    return () => { subs.delete(cb); };
  },
};

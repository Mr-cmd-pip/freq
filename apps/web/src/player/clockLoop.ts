import { PlaybackClock } from './clock';

type Source = () => { time: number; playing: boolean };
const clock = new PlaybackClock();
const subs = new Set<(t: number) => void>();
let source: Source = () => ({ time: 0, playing: false });
let raf = 0;
let last = 0;

function frame(now: number) {
  const s = source();
  clock.sample(s.time, s.playing, now);
  last = clock.read(now);
  subs.forEach((cb) => cb(last));
  raf = subs.size ? requestAnimationFrame(frame) : 0;
}

/** The single clock the lyrics view consumes. One rAF loop, runs only while someone is subscribed. */
export const playbackClock = {
  setSource(s: Source) { source = s; },
  /** Current interpolated playback time in seconds. */
  now: () => (raf ? last : source().time),
  subscribe(cb: (t: number) => void) {
    subs.add(cb);
    if (!raf) raf = requestAnimationFrame(frame);
    return () => { subs.delete(cb); };
  },
};

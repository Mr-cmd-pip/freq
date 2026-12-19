import { queueClass, sameClass, usableCopy, type Track } from '@freq/shared';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { api } from '../api';
import { HtmlAudioAdapter } from './htmlAudio';
import type { PlaybackAdapter } from './adapter';
import { playbackClock } from './clockLoop';
import { SpotifyAdapter } from './spotifyAdapter';
import { useLibrary } from '../library';
import { useSession } from '../session';
import { begin as beginListen, flush as endListen } from '../insights/recorder';
import { useDevicePlays } from './devicePlays';
import { useSleep } from './sleep';

export type Repeat = 'off' | 'all' | 'one';
export type Status = 'idle' | 'loading' | 'playing' | 'paused' | 'error';
export interface QItem { qid: string; track: Track }

let qn = 0;
const item = (track: Track): QItem => ({ qid: `q${++qn}`, track });

/** Two <audio> adapters (so they can crossfade) plus the Spotify SDK adapter, which takes over while a `spotify` track is current. */
const pool: [HtmlAudioAdapter, HtmlAudioAdapter] = [new HtmlAudioAdapter(), new HtmlAudioAdapter()];
const spotify = new SpotifyAdapter();
let active = 0, onSpotify = false;
const cur = (): PlaybackAdapter => (onSpotify ? spotify : pool[active]!);
const other = (): PlaybackAdapter => pool[1 - active]!;

function reasonFor(t: Track): string | null {
  if (t.playback.kind === 'none') return t.playback.reason;
  if (t.playback.kind === 'spotify') {
    const { user, premiumDenied, spotify: cfg } = useSession.getState();
    if (cfg && cfg.content === false) return 'Spotify music is switched off in this deployment.';
    if (!user?.spotifyLinked) return 'Connect Spotify (Premium) from your Library to play this.';
    if (premiumDenied) return 'Spotify Premium is required for full playback.';
  }
  return null;
}
/** Not playable only if no copy of the recording is (a merged Spotify+full-stream track still plays the full stream without Spotify). */
export const unplayableReason = (t: Track): string | null => (usableCopy(t, reasonFor) ? null : reasonFor(t));

interface PlayerState {
  queue: QItem[]; index: number; status: Status; notice: string | null;
  volume: number; shuffle: boolean; repeat: Repeat; crossfade: number; durationSec: number;
  playTracks(tracks: Track[], start?: number): void;
  playQueueIndex(i: number): void;
  addToQueue(t: Track, next?: boolean): void;
  removeFromQueue(qid: string): void;
  /** Drop everything after the current track. */
  clearUpcoming(): void;
  reorder(queue: QItem[]): void;
  togglePlay(): void; next(auto?: boolean): void; prev(): void; seek(sec: number): void; seekBy(d: number): void;
  setVolume(v: number): void; toggleMute(): void; toggleShuffle(): void; cycleRepeat(): void; setCrossfade(s: number): void;
  /** Fade the sound out over `seconds`, then pause (sleep timer). The saved volume is left alone. */
  sleepStop(seconds: number): void;
  /** Try the current track again from where it stopped (after an error or when the connection returns). */
  retry(): void;
}

let history: number[] = [];
let shufflePlayed = new Set<string>();
let retried = new Set<string>();
let fadeRaf = 0;
let preMute = 0.8;

export const usePlayer = create<PlayerState>()(persist((set, get) => {
  const sync = () => {
    const a = cur(), s = get();
    if (s.status === 'error' || s.status === 'idle') return;
    set({ status: a.paused ? 'paused' : 'playing', durationSec: a.duration });
  };

  function pickNext(auto: boolean, index = get().index): number {
    const { queue, repeat, shuffle } = get();
    if (!queue.length) return -1;
    if (auto && repeat === 'one') return index;
    if (shuffle) {
      let pool = queue.map((_, i) => i).filter((i) => i !== index && !shufflePlayed.has(queue[i]!.qid));
      if (!pool.length) { if (repeat !== 'all') return -1; shufflePlayed = new Set(); pool = queue.map((_, i) => i).filter((i) => i !== index); }
      return pool.length ? pool[Math.floor(Math.random() * pool.length)]! : repeat === 'all' ? index : -1;
    }
    return index + 1 < queue.length ? index + 1 : repeat === 'all' ? 0 : -1;
  }

  /** Next index that can actually be heard, skipping unplayable tracks (e.g. Spotify-only without Premium). */
  function pickPlayable(auto: boolean): number {
    let from = get().index;
    for (let tries = get().queue.length; tries > 0; tries--) {
      const c = pickNext(auto, from);
      if (c < 0) return -1;
      const t = get().queue[c]!;
      if (!unplayableReason(t.track)) return c;
      shufflePlayed.add(t.qid); from = c; auto = false;
    }
    return -1;
  }

  async function start(i: number, opts: { fade?: boolean; at?: number } = {}) {
    const { queue, volume, crossfade } = get(); let q = queue[i];
    if (!q) return;
    set({ index: i, notice: null });
    shufflePlayed.add(q.qid);
    // An alternate copy may only stand in if it is in the same class: Spotify and other sources are never swapped into each other's queue.
    const alt = usableCopy(q.track, reasonFor), copy = alt && queueClass(alt.provider) === queueClass(q.track.provider) ? alt : (reasonFor(q.track) ? null : q.track);
    const reason = copy ? null : reasonFor(q.track);
    if (copy && copy !== q.track) { // swap the queue entry to the copy we can play so the UI, adapter choice and error retry all agree
      q = { ...q, track: copy }; const qq = q; set((s) => ({ queue: s.queue.map((x) => (x.qid === qq.qid ? qq : x)) }));
    }
    if (reason) { cur().pause(); set({ status: 'error', notice: `Not playable: ${reason}` }); return; }

    const wantSpotify = q.track.playback.kind === 'spotify';
    if (wantSpotify !== onSpotify) { cur().pause(); onSpotify = wantSpotify; } // switching engines: silence the old one, no crossfade across engines
    else if (!wantSpotify) other().pause();
    const fade = !!opts.fade && crossfade > 0 && !cur().paused && !onSpotify && queueClass(q.track.provider) === 'other';   // never crossfade Spotify (policy III.7)
    const from = cur(), to = fade ? other() : cur();
    if (fade) active = 1 - active; // new track becomes the clock source immediately
    set({ status: 'loading' });
    try {
      to.setVolume(fade ? 0 : volume);
      await to.load(q.track);
      if (opts.at) to.seek(opts.at);
      await to.play();
      if (fade) rampVolumes(from, to, crossfade, () => get().volume); else if (!onSpotify) other().pause();
      set({ durationSec: to.duration });
      beginListen(q.track);   // listening statistics (device only; the shared rules drop Spotify, the demo and previews)
      if (q.track.provider !== 'demo') useDevicePlays.getState().add(q.track);   // the synthetic demo is not a listening history entry
      // Local files never leave the device. Spotify plays are not recorded either: its developer terms bar storing Spotify content and building usage statistics from it.
      if (q.track.provider !== 'local' && q.track.provider !== 'spotify' && q.track.provider !== 'demo') useLibrary.getState().recordPlay(q.track);
    } catch (e) {
      if ((e as Error).name === 'AbortError') return; // superseded by a newer load
      const blocked = (e as Error).name === 'NotAllowedError';
      set({ status: blocked ? 'paused' : 'error', notice: blocked ? 'Press play to start (browser blocked autoplay).' : `Couldn't start playback: ${(e as Error).message}` });   // 'error' offers Try again
    }
  }

  function rampVolumes(from: PlaybackAdapter, to: PlaybackAdapter, seconds: number, vol: () => number) {
    cancelAnimationFrame(fadeRaf);
    const t0 = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / (seconds * 1000));
      to.setVolume(vol() * Math.sin(k * Math.PI / 2)); from.setVolume(vol() * Math.cos(k * Math.PI / 2)); // equal-power
      if (k < 1) fadeRaf = requestAnimationFrame(step); else { from.pause(); from.setVolume(vol()); }
    };
    fadeRaf = requestAnimationFrame(step);
  }

  /** Audio errors are usually an expired signed URL: re-fetch the track once and retry. */
  async function onError() {
    const q = get().queue[get().index];
    if (onSpotify) { set({ status: 'error', notice: spotify.lastError ?? 'Spotify playback failed.' }); return; } // not an expired URL; refetching won't help
    if (q?.track.provider === 'local') { set({ status: 'error', notice: `Couldn’t play “${q.track.title}” — this browser couldn’t decode the file.` }); return; } // a local file has nothing to re-fetch
    if (!q || retried.has(q.qid)) { set({ status: 'error', notice: `Couldn't play “${q?.track.title ?? 'track'}” — the audio source failed.` }); return; }
    retried.add(q.qid);
    try {
      const fresh = await api.track(q.track.id, true);
      set((s) => ({ queue: s.queue.map((x) => (x.qid === q.qid ? { ...x, track: fresh } : x)) }));
      await start(get().index);
    } catch (e) { set({ status: 'error', notice: `Couldn't refresh “${q.track.title}”: ${(e as Error).message}` }); }
  }

  for (const a of [...pool, spotify]) {
    a.on('state', () => { if (a === cur()) sync(); });
    a.on('error', () => { if (a === cur()) void onError(); });
    a.on('ended', () => {
      if (a !== cur()) return;
      endListen();
      if (useSleep.getState().atTrackEnd) { useSleep.getState().cancel(); set({ status: 'paused' }); return; }   // sleep timer: stop here
      const n = pickPlayable(true);
      if (n >= 0) { history.push(get().index); void start(n); } else set({ status: 'paused' });
    });
  }

  // Start the next track early while the current one fades out.
  setInterval(() => {
    const { crossfade, status, repeat } = get(), a = cur();
    if (onSpotify || crossfade <= 0 || status !== 'playing' || repeat === 'one' || !a.duration) return;
    if (a.duration - a.currentTime <= crossfade && a.duration - a.currentTime > 0.3) {
      const n = pickPlayable(true);
      if (n >= 0) { history.push(get().index); void start(n, { fade: true }); }
    }
  }, 250);
  // Back online after a failed stream: try the same track again from where it stopped.
  if (typeof addEventListener === 'function') addEventListener('online', () => { if (get().status === 'error' && !onSpotify && get().queue[get().index]?.track.provider !== 'local') get().retry(); });
  playbackClock.setSource(() => ({ time: cur().currentTime, playing: !cur().paused }));

  return {
    queue: [], index: -1, status: 'idle', notice: null, volume: 0.8, shuffle: false, repeat: 'off', crossfade: 0, durationSec: 0,
    playTracks(tracks, start0 = 0) {
      history = []; shufflePlayed = new Set(); retried = new Set();
      // One queue never mixes Spotify with other sources (Spotify's design rules); the clicked track decides which class plays.
      const { items, start: at, dropped } = sameClass(tracks, start0);
      set({ queue: items.map(item), notice: dropped ? `${dropped} track${dropped > 1 ? 's' : ''} from ${items[at] && queueClass(items[at]!.provider) === 'spotify' ? 'other sources' : 'Spotify'} play separately and ${dropped > 1 ? 'were' : 'was'} left out of this queue.` : null });
      void start(at);
    },
    playQueueIndex(i) { history.push(get().index); void start(i); },
    addToQueue(t, next) {
      const cur0 = get().queue[get().index]?.track ?? get().queue[0]?.track;
      if (cur0 && queueClass(cur0.provider) !== queueClass(t.provider)) { set({ notice: `${t.provider === 'spotify' ? 'Spotify tracks' : 'Tracks from other sources'} can’t be queued together with ${t.provider === 'spotify' ? 'other sources' : 'Spotify'}.` }); return; }
      set((s) => { const q = [...s.queue], at = next ? s.index + 1 : q.length; q.splice(at, 0, item(t)); return { queue: q }; });
    },
    removeFromQueue(qid) {
      const { queue, index } = get(), i = queue.findIndex((x) => x.qid === qid);
      if (i < 0) return;
      set({ queue: queue.filter((x) => x.qid !== qid), index: i < index ? index - 1 : index });
    },
    clearUpcoming() { set((s) => ({ queue: s.queue.slice(0, s.index + 1) })); },
    reorder(next) { const id = get().queue[get().index]?.qid; set({ queue: next, index: Math.max(0, next.findIndex((x) => x.qid === id)) }); },
    togglePlay() {
      const s = get(), a = cur();
      if (s.index < 0) return;
      if (s.status === 'error' && s.notice?.startsWith('Not playable')) return;
      if (a.paused) { void a.play().catch((e: Error) => set({ notice: e.message })); } else a.pause();
    },
    next(auto = false) {
      const n = pickPlayable(auto);
      if (n >= 0) { history.push(get().index); void start(n); }
    },
    prev() {
      if (cur().currentTime > 3 || get().index <= 0 && !history.length) { cur().seek(0); return; }
      const i = history.pop() ?? get().index - 1;
      void start(Math.max(0, i));
    },
    seek(sec) { cur().seek(sec); },
    seekBy(d) { const a = cur(); a.seek(Math.min(Math.max(0, a.currentTime + d), a.duration || Infinity)); },
    setVolume(v) { cur().setVolume(v); set({ volume: v }); },
    toggleMute() { const v = get().volume; if (v > 0) { preMute = v; get().setVolume(0); } else get().setVolume(preMute); },
    toggleShuffle() { shufflePlayed = new Set(); set((s) => ({ shuffle: !s.shuffle })); },
    cycleRepeat() { set((s) => ({ repeat: s.repeat === 'off' ? 'all' : s.repeat === 'all' ? 'one' : 'off' })); },
    setCrossfade(s) { set({ crossfade: s }); },
    sleepStop(seconds) {
      if (get().status !== 'playing') return;
      const a = cur(), t0 = performance.now(), v0 = get().volume;
      cancelAnimationFrame(fadeRaf);
      const step = (now: number) => {
        const k = Math.min(1, (now - t0) / (seconds * 1000));
        if (cur() !== a || get().status !== 'playing') { a.setVolume(get().volume); return; }   // the listener took over: put the volume back and stop fading
        a.setVolume(v0 * (1 - k));
        if (k < 1) fadeRaf = requestAnimationFrame(step); else { get().togglePlay(); a.setVolume(get().volume); }
      };
      fadeRaf = requestAnimationFrame(step);
    },
    retry() {
      const { index, status } = get(), q = get().queue[index];
      if (!q || status === 'playing' || status === 'loading') return;
      retried.delete(q.qid); void start(index, { at: cur().currentTime || 0 });
    },
  };
}, { name: 'freq-player', partialize: (s) => ({ volume: s.volume, shuffle: s.shuffle, repeat: s.repeat, crossfade: s.crossfade }) }));

export const currentTrack = (s: PlayerState): Track | undefined => s.queue[s.index]?.track;
export const getAdapterTime = () => cur().currentTime;

/** Test hook (Playwright): jump the active adapter to a time without waiting in real time. */
if (import.meta.env.DEV || import.meta.env.MODE === 'e2e') {
  (window as unknown as { __freq: unknown }).__freq = { seek: (s: number) => cur().seek(s), time: () => cur().currentTime, store: usePlayer, sleep: useSleep };
}
// Anything that changes the player (play, pause, track, seek bookkeeping) restarts the lyric clock loop if it had idled while paused.
usePlayer.subscribe(() => playbackClock.wake());

/** Audio output device (where the browser supports choosing one: Chromium). Spotify's own player always uses the system default. */
type Sinkable = HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> };
export const canChooseOutput = typeof HTMLMediaElement !== 'undefined' && 'setSinkId' in HTMLMediaElement.prototype;
export async function setOutput(id: string): Promise<void> {
  if (!canChooseOutput) throw new Error('This browser can’t choose an audio output.');
  await Promise.all(pool.map((a) => (a.el as Sinkable).setSinkId!(id)));
  try { localStorage.setItem('freq.output', id); } catch { /* not persisted */ }
}
/** Re-apply the saved device at startup; a device that has gone away falls back to the default silently. */
export function restoreOutput() { let id = ''; try { id = localStorage.getItem('freq.output') ?? ''; } catch { /* none */ } if (canChooseOutput && id) void setOutput(id).catch(() => { try { localStorage.removeItem('freq.output'); } catch { /* none */ } }); }
restoreOutput();

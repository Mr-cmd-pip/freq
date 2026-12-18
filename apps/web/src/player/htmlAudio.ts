import type { Track } from '@freq/shared';
import { asset } from '../api';
import type { AdapterEvent, PlaybackAdapter } from './adapter';

/** Full streams (Jamendo, Audius, demo) and 30s previews (Deezer, iTunes) via <audio>. */
export class HtmlAudioAdapter implements PlaybackAdapter {
  readonly id = 'html5' as const;
  readonly el = new Audio();
  constructor() { this.el.preload = 'auto'; this.el.crossOrigin = null; }

  canPlay(t: Track) { return t.playback.kind === 'full' || t.playback.kind === 'preview'; }
  async load(t: Track) {
    if (t.playback.kind !== 'full' && t.playback.kind !== 'preview') throw new Error('Track has no audio source');
    this.el.src = asset(t.playback.url)!;
    this.el.load();
  }
  play() { return this.el.play(); }
  pause() { this.el.pause(); }
  seek(sec: number) { this.el.currentTime = Math.max(0, sec); }
  setVolume(v: number) { this.el.volume = Math.min(1, Math.max(0, v)); }
  get currentTime() { return this.el.currentTime; }
  get duration() { return Number.isFinite(this.el.duration) ? this.el.duration : 0; }
  get paused() { return this.el.paused; }
  on(ev: AdapterEvent, cb: () => void) {
    const names = ev === 'state' ? ['play', 'pause', 'waiting', 'playing', 'loadedmetadata'] : [ev];
    names.forEach((n) => this.el.addEventListener(n, cb));
    return () => names.forEach((n) => this.el.removeEventListener(n, cb));
  }
  destroy() { this.el.pause(); this.el.removeAttribute('src'); this.el.load(); }
}

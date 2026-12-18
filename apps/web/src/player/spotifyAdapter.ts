import { playbackClock } from './clockLoop';
import type { Track } from '@freq/shared';
import { api } from '../api';
import { useSession } from '../session';
import type { AdapterEvent, PlaybackAdapter } from './adapter';

/* Minimal typings for the parts of the Web Playback SDK we use (it ships none). */
interface SpState { paused: boolean; position: number; duration: number; track_window: { current_track: { uri: string } } }
interface SpPlayer {
  connect(): Promise<boolean>; disconnect(): void; addListener(ev: string, cb: (x: never) => void): void;
  pause(): Promise<void>; resume(): Promise<void>; seek(ms: number): Promise<void>; setVolume(v: number): Promise<void>; activateElement(): Promise<void>;
}
declare global {
  interface Window {
    Spotify?: { Player: new (o: { name: string; getOAuthToken: (cb: (t: string) => void) => void; volume?: number }) => SpPlayer };
    onSpotifyWebPlaybackSDKReady?: () => void;
  }
}

function loadSdk(): Promise<void> {
  if (window.Spotify) return Promise.resolve(); // already loaded (or injected by a test)
  return new Promise((resolve, reject) => {
    window.onSpotifyWebPlaybackSDKReady = () => resolve();
    const s = document.createElement('script');
    s.src = 'https://sdk.scdn.co/spotify-player.js'; s.async = true;
    s.onerror = () => reject(new Error('Couldn’t load the Spotify player (blocked or offline).'));
    document.head.append(s);
  });
}

/**
 * Plays `spotify` tracks through the Web Playback SDK (Premium only). The SDK exposes position snapshots, not a live clock,
 * so currentTime is extrapolated from the last snapshot using the local monotonic clock.
 */
export class SpotifyAdapter implements PlaybackAdapter {
  readonly id = 'spotify' as const;
  lastError: string | null = null;
  private player?: SpPlayer; private deviceId?: string; private connecting?: Promise<void>; private onReady?: () => void;
  private uri = ''; private started = false; private pendingSeek = 0;
  private pos = 0; private at = 0; private dur = 0; private isPaused = true; private vol = 0.8;
  private ls = new Map<AdapterEvent, Set<() => void>>();
  private emit(ev: AdapterEvent) { this.ls.get(ev)?.forEach((f) => f()); }
  private fail(msg: string) { this.lastError = msg; this.emit('error'); }

  canPlay(t: Track) { return t.playback.kind === 'spotify'; }

  private connect(): Promise<void> {
    this.connecting ??= (async () => {
      await loadSdk();
      await new Promise<void>((resolve, reject) => {
        const p = new window.Spotify!.Player({
          name: 'Freq', volume: this.vol,
          getOAuthToken: (cb) => { api.spotifyToken().then((r) => cb(r.accessToken), (e: Error) => { this.fail(e.message); reject(e); }); },
        });
        const on = <T,>(ev: string, f: (x: T) => void) => p.addListener(ev, f as (x: never) => void);
        on<{ device_id: string }>('ready', ({ device_id }) => { this.deviceId = device_id; this.onReady?.(); resolve(); });
        on('not_ready', () => { this.deviceId = undefined; });
        on<{ message: string }>('initialization_error', (e) => reject(new Error(`Spotify player can’t run in this browser: ${e.message}`)));
        on<{ message: string }>('authentication_error', (e) => reject(new Error(`Spotify rejected the login: ${e.message}. Reconnect Spotify.`)));
        on('account_error', () => { useSession.setState({ premiumDenied: true }); reject(new Error('Spotify Premium is required to play full tracks.')); });
        on<{ message: string }>('playback_error', (e) => this.fail(e.message));
        on<SpState | null>('player_state_changed', (s) => this.onState(s));
        this.player = p;
        void p.connect().then((ok) => { if (!ok) reject(new Error('Couldn’t connect to Spotify.')); });
      });
    })().catch((e) => { this.connecting = undefined; this.player?.disconnect(); this.player = undefined; throw e; });
    return this.connecting;
  }

  /** The SDK device can drop offline (`not_ready`: network blip, throttled tab, another device took over). Reconnect and wait for it instead of sending no device. */
  private async ensureDevice(): Promise<string> {
    if (this.deviceId) return this.deviceId;
    await new Promise<void>((resolve, reject) => {
      const t = setTimeout(() => { this.onReady = undefined; reject(new Error('The Spotify player went offline and didn’t come back. Reload the page and try again.')); }, 8000);
      this.onReady = () => { clearTimeout(t); this.onReady = undefined; resolve(); };
      void this.player?.connect();
    });
    return this.deviceId!;
  }

  private onState(s: SpState | null) {
    if (!s || !this.started || s.track_window.current_track.uri !== this.uri) return; // another track/device; ignore
    // The SDK has no "ended" event: a finished track reports paused at 0 while our clock was within a few seconds of the end.
    if (s.paused && s.position === 0 && !this.isPaused && this.dur && this.currentTime * 1000 >= this.dur - 3000) {
      this.isPaused = true; this.pos = 0; this.emit('ended'); return;
    }
    this.pos = s.position; this.at = performance.now(); this.dur = s.duration; this.isPaused = s.paused;
    this.emit('state');
  }

  async load(t: Track) {
    if (t.playback.kind !== 'spotify') throw new Error('Not a Spotify track');
    await this.connect();
    void this.player!.activateElement().catch(() => {}); // lets the browser autoplay after a user gesture
    this.uri = t.playback.uri; this.started = false; this.pendingSeek = 0; this.pos = 0; this.dur = t.durationMs; this.isPaused = true; this.lastError = null;
  }
  async play() {
    if (!this.started) {
      await api.spotifyPlay(await this.ensureDevice(), this.uri, this.pendingSeek * 1000); // the SDK can't start a track itself; the Web API tells this device to
      this.started = true; this.pos = this.pendingSeek * 1000;
    } else await this.player!.resume();
    this.at = performance.now(); this.isPaused = false; this.emit('state');
  }
  pause() {
    if (this.isPaused) return;
    this.pos = this.currentTime * 1000; this.isPaused = true;
    if (this.started) void this.player?.pause();
    this.emit('state');
  }
  seek(sec: number) {
    const ms = Math.max(0, sec * 1000);
    if (!this.started) { this.pendingSeek = ms / 1000; this.pos = ms; return; }
    this.pos = ms; this.at = performance.now();
    void this.player?.seek(ms); playbackClock.wake();
  }
  setVolume(v: number) { this.vol = v; void this.player?.setVolume(v); }
  get currentTime() { const ms = this.isPaused ? this.pos : this.pos + (performance.now() - this.at); return Math.min(ms, this.dur || ms) / 1000; }
  get duration() { return this.dur / 1000; }
  get paused() { return this.isPaused; }
  on(ev: AdapterEvent, cb: () => void) {
    if (!this.ls.has(ev)) this.ls.set(ev, new Set());
    this.ls.get(ev)!.add(cb);
    return () => void this.ls.get(ev)?.delete(cb);
  }
  destroy() { this.player?.disconnect(); this.player = undefined; this.connecting = undefined; }
}

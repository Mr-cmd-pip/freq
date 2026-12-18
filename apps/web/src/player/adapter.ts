import type { Track } from '@freq/shared';

export type AdapterEvent = 'ended' | 'error' | 'state';

/** One way of making sound. HTML5 audio now; Spotify Web Playback SDK in Stage 3. */
export interface PlaybackAdapter {
  readonly id: 'html5' | 'spotify';
  canPlay(track: Track): boolean;
  load(track: Track): Promise<void>;
  play(): Promise<void>;
  pause(): void;
  seek(sec: number): void;
  setVolume(v: number): void;
  readonly currentTime: number;
  readonly duration: number;
  readonly paused: boolean;
  on(ev: AdapterEvent, cb: () => void): () => void;
  destroy(): void;
}

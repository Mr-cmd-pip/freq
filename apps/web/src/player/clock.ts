/**
 * High-precision playback clock. `audio.currentTime` advances in coarse steps (and is quantized in some
 * browsers); the lyrics view needs a smooth value every frame. We extrapolate with performance.now() between
 * media-time updates, re-snap when drift is noticeable (seek, stall) and hold still if the media clock stops advancing.
 */
export class PlaybackClock {
  private media = 0;
  private anchorMedia = 0;
  private anchorAt = 0;
  private lastAdvanceAt = 0;
  private playing = false;
  constructor(private maxDriftSec = 0.04, private stallMs = 250) {}

  /** Feed the latest raw media time each frame (cheap). */
  sample(mediaTime: number, playing: boolean, nowMs: number) {
    const predicted = this.read(nowMs);
    if (mediaTime !== this.media) { this.media = mediaTime; this.lastAdvanceAt = nowMs; }
    if (playing !== this.playing || Math.abs(mediaTime - predicted) > this.maxDriftSec) {
      this.anchorMedia = mediaTime; this.anchorAt = nowMs;
    }
    if (playing && !this.playing) this.lastAdvanceAt = nowMs;
    this.playing = playing;
  }

  read(nowMs: number): number {
    if (!this.playing) return this.media;
    if (nowMs - this.lastAdvanceAt > this.stallMs) return this.media; // buffering/stalled: don't run ahead
    return this.anchorMedia + (nowMs - this.anchorAt) / 1000;
  }
}

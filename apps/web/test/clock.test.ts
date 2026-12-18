import { describe, expect, it } from 'vitest';
import { PlaybackClock } from '../src/player/clock';

describe('PlaybackClock', () => {
  it('interpolates between coarse media-time updates', () => {
    const c = new PlaybackClock();
    c.sample(10.0, true, 1000);
    c.sample(10.0, true, 1016); // media clock hasn't ticked yet
    expect(c.read(1016)).toBeCloseTo(10.016, 3);
  });
  it('does not jump backwards on small jitter', () => {
    const c = new PlaybackClock();
    c.sample(10.0, true, 1000); c.sample(10.0, true, 1030);
    const before = c.read(1030);               // 10.030
    c.sample(10.02, true, 1030);               // media reports slightly behind our extrapolation
    expect(c.read(1030)).toBeGreaterThanOrEqual(before - 1e-9);
  });
  it('snaps on seek (large drift)', () => {
    const c = new PlaybackClock();
    c.sample(10, true, 1000); c.sample(10.1, true, 1100);
    c.sample(42, true, 1116);
    expect(c.read(1116)).toBeCloseTo(42, 3);
  });
  it('holds still while paused', () => {
    const c = new PlaybackClock();
    c.sample(5, false, 1000);
    expect(c.read(5000)).toBe(5);
  });
  it('holds at the media time when playback stalls (buffering)', () => {
    const c = new PlaybackClock();
    c.sample(5, true, 1000); c.sample(5.2, true, 1200);
    c.sample(5.2, true, 2000); // no media progress for 800ms
    expect(c.read(2000)).toBeCloseTo(5.2, 3);
  });
});

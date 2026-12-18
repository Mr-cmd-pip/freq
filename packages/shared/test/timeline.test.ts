import { describe, expect, it } from 'vitest';
import { activeIndices, buildTimeline, currentIndex, parseLRC, wordProgress } from '../src';

const lrc = parseLRC('[00:10.00]one two\n[00:13.00]three\n[00:40.00]four five\n[00:44.00]six', { durationSec: 50 });
const tl = buildTimeline(lrc.lines);

describe('timeline', () => {
  it('inserts a gap for the intro and for the long instrumental break, not between close lines', () => {
    expect(tl.map((i) => i.kind)).toEqual(['gap', 'line', 'line', 'gap', 'line', 'line']);
    expect(tl[0]).toMatchObject({ start: 0, end: 10 });
    expect(tl[3]!.end).toBe(40);
  });
  it('currentIndex: −1 before first item is impossible with a gap, then follows start times', () => {
    expect(currentIndex(tl, 0)).toBe(0);                  // intro gap is current from t=0
    expect(currentIndex(tl, 9.99)).toBe(0);
    expect(currentIndex(tl, 10)).toBe(1);
    expect(currentIndex(tl, 20)).toBe(3);                 // inside the instrumental gap
    expect(currentIndex(tl, 999)).toBe(5);
    expect(currentIndex(buildTimeline([]), 5)).toBe(-1);
  });
  it('active set ends when the line ends (gap shows during silence)', () => {
    const lineTwoEnd = tl[2]!.end;
    expect(activeIndices(tl, 11)).toEqual([1]);
    expect(activeIndices(tl, lineTwoEnd + 0.01)).toEqual([3]);
  });
  it('background vocals overlap their main line but never anchor the scroll', () => {
    const l = parseLRC('[00:05.00]v1: Main line goes on and on\n[00:06.00](backing)\n[00:12.00]next');
    const t2 = buildTimeline(l.lines);
    const bgIdx = t2.findIndex((i) => i.kind === 'line' && i.line.isBackground);
    expect(activeIndices(t2, 6.5)).toContain(bgIdx);
    expect(activeIndices(t2, 6.5).length).toBe(2);
    expect(currentIndex(t2, 6.5)).toBe(bgIdx - 1);
  });
  it('wordProgress is clamped and linear', () => {
    const w = { text: 'x', start: 2, end: 4 };
    expect([0, 2, 3, 4, 9].map((t) => wordProgress(w, t))).toEqual([0, 0, 0.5, 1, 1]);
    expect(wordProgress({ text: 'z', start: 1, end: 1 }, 1)).toBe(0);
  });
  it('estimated word timings stay inside their line and are monotonic', () => {
    for (const l of lrc.lines) {
      l.words.forEach((w, i) => { expect(w.start).toBeGreaterThanOrEqual(l.start); expect(w.end).toBeLessThanOrEqual(l.end + 1e-9); if (i) expect(w.start).toBeCloseTo(l.words[i - 1]!.end); });
    }
  });
});

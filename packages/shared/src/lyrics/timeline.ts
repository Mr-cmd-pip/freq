import type { LyricLine, LyricWord } from './types';

export type TimelineItem =
  | { kind: 'line'; start: number; end: number; line: LyricLine }
  | { kind: 'gap'; start: number; end: number };

/** Lines in order, with a `gap` item wherever ≥ `minGap` seconds pass without singing (including the intro). */
export function buildTimeline(lines: LyricLine[], minGap = 4): TimelineItem[] {
  const items: TimelineItem[] = [];
  let sungUntil = 0;
  for (const line of lines) {
    if (!line.isBackground && line.start - sungUntil >= minGap) items.push({ kind: 'gap', start: sungUntil, end: line.start });
    items.push({ kind: 'line', start: line.start, end: line.end, line });
    sungUntil = Math.max(sungUntil, line.end);
  }
  return items;
}

/** The scroll anchor: last non-background item that has started by `t` (−1 before the first). Binary search over start times. */
export function currentIndex(items: TimelineItem[], t: number): number {
  let lo = 0, hi = items.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (items[mid]!.start <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1;
  }
  while (ans >= 0 && isBg(items[ans]!)) ans--; // background lines never anchor the scroll
  return ans;
}

const isBg = (i: TimelineItem) => i.kind === 'line' && i.line.isBackground;

/** All items being sung/shown at `t` (a main line and its background vocals can overlap). Scans back a few items from the anchor. */
export function activeIndices(items: TimelineItem[], t: number, lookback = 4): number[] {
  const cur = currentIndex(items, t);
  const out: number[] = [];
  for (let i = Math.max(0, cur - lookback); i < items.length && items[i]!.start <= t; i++) if (t < items[i]!.end) out.push(i);
  return out;
}

/** 0..1 through a word at time `t`. */
export const wordProgress = (w: LyricWord, t: number) => (t <= w.start ? 0 : t >= w.end ? 1 : (t - w.start) / (w.end - w.start || 1));

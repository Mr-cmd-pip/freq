import type { LyricWord } from './types';

/** Distribute [start,end] across the words of `text` by character weight (punctuation ignored, min weight 1). */
export function estimateWords(text: string, start: number, end: number): LyricWord[] {
  const tokens = text.match(/\S+\s*/g) ?? [];
  if (!tokens.length) return [];
  const weights = tokens.map((t) => Math.max(1, (t.match(/[\p{L}\p{N}]/gu) ?? []).length));
  const total = weights.reduce((a, b) => a + b, 0), span = Math.max(0, end - start);
  let acc = 0;
  return tokens.map((t, i) => {
    const s = start + (acc / total) * span;
    acc += weights[i]!;
    const e = i === tokens.length - 1 ? end : start + (acc / total) * span;
    return { text: t, start: s, end: e };
  });
}

/** A sung line lasts roughly this long even if the next line starts much later (leaves room for instrumental gaps). */
export const maxLineSeconds = (text: string) => Math.max(2.5, text.length * 0.15);

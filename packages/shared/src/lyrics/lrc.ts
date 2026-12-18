import { estimateWords, maxLineSeconds } from './estimate';
import type { LyricLine, Lyrics, LyricWord } from './types';

const LEAD_TS = /^\s*\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/;
const WORD_TS = /<(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?>/g;
const secs = (m: string, s: string, f?: string) => Number(m) * 60 + Number(s) + (f ? Number(`0.${f}`) : 0); // 2 digits = centiseconds, 3 = ms

interface Entry { start: number; raw: string }

/**
 * LRC and Enhanced LRC. Supports: several timestamps per line, 1–3 digit fractions, `[offset:±ms]`
 * (positive = lyrics earlier, per the LRC convention), metadata tags (ignored), `<mm:ss.xx>` word tags,
 * `v1:`/`v2:` agent prefixes, and backing vocals as `[bg: …]` or a fully parenthesised line.
 */
export function parseLRC(text: string, opts: { durationSec?: number; source?: string } = {}): Lyrics {
  const offset = Number(/^\s*\[offset:\s*([+-]?\d+)\s*\]/im.exec(text)?.[1] ?? 0) / 1000;
  const entries: Entry[] = [];
  for (const line of text.split(/\r?\n/)) {
    let rest = line, m: RegExpExecArray | null;
    const times: number[] = [];
    while ((m = LEAD_TS.exec(rest))) { times.push(secs(m[1]!, m[2]!, m[3])); rest = rest.slice(m[0].length); }
    for (const t of times) entries.push({ start: Math.max(0, t - offset), raw: rest });
  }
  entries.sort((a, b) => a.start - b.start); // stable

  const isBgRaw = (raw: string) => /^(v[12]:\s*)?(\[bg:.*\]|\(.*\))$/i.test(raw.trim());
  const lines: LyricLine[] = [];
  entries.forEach((e, i) => {
    let raw = e.raw.trim();
    if (!raw) return; // empty timestamp = "silence from here": only used as the previous line's end cap below
    let agent: 'v1' | 'v2' = 'v1', isBackground = false;
    const ag = /^(v[12]):\s*/i.exec(raw);
    if (ag) { agent = ag[1]!.toLowerCase() as 'v1' | 'v2'; raw = raw.slice(ag[0].length); }
    const bg = /^\[bg:\s*(.*)\]$/i.exec(raw);
    if (bg) { isBackground = true; raw = bg[1]!; } else if (/^\(.*\)$/.test(raw)) isBackground = true;

    // A main line ends at the next *main* entry: backing vocals overlap it instead of cutting it off.
    const nextEntry = entries.slice(i + 1).find((n) => isBackground || !isBgRaw(n.raw));
    const nextStart = nextEntry?.start ?? opts.durationSec ?? Infinity;
    const plain = raw.replace(WORD_TS, '');
    const hardEnd = Math.min(nextStart, opts.durationSec ?? Infinity);
    const capped = Math.min(hardEnd, e.start + maxLineSeconds(plain));

    if (!WORD_TS.test(raw)) { WORD_TS.lastIndex = 0; lines.push({ start: e.start, end: capped, agent, isBackground, words: estimateWords(raw, e.start, capped), estimated: true }); return; }
    WORD_TS.lastIndex = 0;
    const words = enhancedWords(raw, e.start, capped);
    lines.push({ start: e.start, end: words.at(-1)?.end ?? capped, agent, isBackground, words });
  });

  const word = lines.some((l) => !l.estimated);
  return { type: word ? 'word' : 'line', source: opts.source ?? 'LRC', syncQuality: word ? 'word' : lines.length ? 'estimated' : 'none', lines };
}

function enhancedWords(raw: string, lineStart: number, lineEnd: number): LyricWord[] {
  const marks: Array<{ t: number; text: string }> = [];
  let last = 0, m: RegExpExecArray | null;
  let lead = '';
  WORD_TS.lastIndex = 0;
  while ((m = WORD_TS.exec(raw))) {
    const chunk = raw.slice(last, m.index);
    if (marks.length) marks[marks.length - 1]!.text = chunk; else lead = chunk;
    marks.push({ t: secs(m[1]!, m[2]!, m[3]), text: '' });
    last = m.index + m[0].length;
  }
  marks[marks.length - 1]!.text = raw.slice(last);
  const words: LyricWord[] = [];
  if (lead.trim()) words.push({ text: lead, start: lineStart, end: marks[0]!.t });
  marks.forEach((mk, i) => {
    if (!mk.text) return; // trailing end-marker
    if (!mk.text.trim()) { const p = words.at(-1); if (p) p.text += mk.text; return; }
    const end = marks.slice(i + 1).find((n) => n.t > mk.t)?.t ?? lineEnd;
    words.push({ text: mk.text, start: mk.t, end: Math.max(end, mk.t) });
  });
  const lastW = words.at(-1); if (lastW) lastW.text = lastW.text.trimEnd();
  return words;
}

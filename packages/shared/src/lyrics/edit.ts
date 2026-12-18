import { estimateWords, maxLineSeconds } from './estimate';
import type { LyricLine, Lyrics, LyricWord } from './types';
import { lineText } from './types';

/** A line that has not been given a time yet (plain text just imported, or a line added in the editor). */
export const UNSET = -1;
export const isStamped = (l: Pick<LyricLine, 'start'>) => l.start >= 0;

const round = (n: number) => Math.round(n * 1000) / 1000;
const mk = (text: string, start: number, agent: 'v1' | 'v2' = 'v1', isBackground = false): LyricLine =>
  ({ start, end: start, agent, isBackground, words: text.trim() ? [{ text: text.trim(), start, end: start }] : [], estimated: true });

/** Editable lyrics from any parse result; unsynced text gets every line UNSET so it can be tapped in. */
export function toEditable(ly: Lyrics): Lyrics {
  if (ly.type !== 'static') return structuredClone(ly);
  return { type: 'line', source: ly.source, syncQuality: 'none', lines: ly.lines.filter((l) => l.words.length).map((l) => mk(lineText(l), UNSET)) };
}

function quality(lines: LyricLine[]): Pick<Lyrics, 'type' | 'syncQuality'> {
  const stamped = lines.filter(isStamped);
  if (!stamped.length) return { type: 'line', syncQuality: 'none' };
  return stamped.some((l) => !l.estimated) ? { type: 'word', syncQuality: 'word' } : { type: 'line', syncQuality: 'estimated' };
}
const finish = (ly: Lyrics, lines: LyricLine[]): Lyrics => ({ ...ly, ...quality(lines), lines });

/**
 * Re-derive line ends and estimated word timings after times changed. A line's end is the next main line's start (capped by a
 * sensible sung length); lines whose words were timed by hand or by a source keep their word times and just move.
 */
export function retime(ly: Lyrics, durationSec = Infinity): Lyrics {
  const lines = ly.lines.map((l) => ({ ...l, words: l.words.map((w) => ({ ...w })) }));
  lines.forEach((l, i) => {
    if (!isStamped(l) || !l.estimated) return;
    const next = lines.slice(i + 1).find((n) => isStamped(n) && (l.isBackground || !n.isBackground));
    const end = Math.min(next?.start ?? durationSec, durationSec, l.start + maxLineSeconds(lineText(l)));
    l.end = round(Math.max(l.start, end));
    l.words = estimateWords(lineText(l), l.start, l.end).map((w) => ({ ...w, start: round(w.start), end: round(w.end) }));
  });
  return finish(ly, lines);
}

const patch = (ly: Lyrics, i: number, f: (l: LyricLine) => LyricLine) => ly.lines.map((l, k) => (k === i ? f(l) : l));
const moved = (l: LyricLine, delta: number): LyricLine => ({ ...l, start: round(l.start + delta), end: round(l.end + delta), words: l.words.map((w) => ({ ...w, start: round(w.start + delta), end: round(w.end + delta) })) });

/** Set one line's start. Hand-timed words move with it; estimated words are re-spread. Lines are kept in time order. */
export function setLineStart(ly: Lyrics, i: number, t: number, durationSec?: number): Lyrics {
  const line = ly.lines[i]; if (!line) return ly;
  const start = round(Math.max(0, t));
  const lines = patch(ly, i, (l) => (isStamped(l) && !l.estimated ? moved(l, start - l.start) : { ...l, start, end: start, words: [{ text: lineText(l), start, end: start }].filter((w) => w.text), estimated: true }));
  return retime(finish(ly, lines), durationSec);
}
export function setLineText(ly: Lyrics, i: number, text: string, durationSec?: number): Lyrics {
  const l = ly.lines[i]; if (!l) return ly;
  const words: LyricWord[] = text.trim() ? [{ text: text.trim(), start: Math.max(0, l.start), end: Math.max(0, l.start) }] : [];
  return retime(finish(ly, patch(ly, i, (x) => ({ ...x, words, estimated: true }))), durationSec);   // editing the words discards hand timings: they no longer match
}
export function setLineFlags(ly: Lyrics, i: number, f: Partial<Pick<LyricLine, 'agent' | 'isBackground'>>): Lyrics { return { ...ly, lines: patch(ly, i, (l) => ({ ...l, ...f })) }; }
export function insertLine(ly: Lyrics, at: number, text = ''): Lyrics { const lines = [...ly.lines]; lines.splice(at, 0, mk(text, UNSET)); return finish(ly, lines); }
export function removeLine(ly: Lyrics, i: number, durationSec?: number): Lyrics { return retime(finish(ly, ly.lines.filter((_, k) => k !== i)), durationSec); }
/** Move every stamped line by `delta` seconds (a global offset). Times never go below zero. */
export function shiftAll(ly: Lyrics, delta: number): Lyrics {
  const floor = Math.min(0, ...ly.lines.filter(isStamped).map((l) => l.start + delta)), d = delta - floor;
  return finish(ly, ly.lines.map((l) => (isStamped(l) ? moved(l, d) : l)));
}
/** Hand-time one word. Marks the line as verified (not estimated). Clamped so words stay ordered inside the line. */
export function setWordTime(ly: Lyrics, i: number, w: number, start: number, end: number): Lyrics {
  const l = ly.lines[i]; if (!l?.words[w]) return ly;
  const prev = l.words[w - 1]?.end ?? 0, s = round(Math.max(prev, start)), e = round(Math.max(s, end));
  const words = l.words.map((x, k) => (k === w ? { ...x, start: s, end: e } : x));
  return finish(ly, patch(ly, i, (x) => ({ ...x, words, estimated: false, start: Math.min(x.start, words[0]!.start), end: Math.max(...words.map((q) => q.end)) })));
}

export interface Issue { level: 'error' | 'warning'; line?: number; message: string }
export function validate(ly: Lyrics, durationSec?: number): Issue[] {
  const out: Issue[] = [];
  let prev = -1;
  ly.lines.forEach((l, i) => {
    const n = i + 1, text = lineText(l);
    if (!text) out.push({ level: 'warning', line: i, message: `Line ${n} is empty.` });
    if (!isStamped(l)) { out.push({ level: 'warning', line: i, message: `Line ${n} has no timestamp yet.` }); return; }
    if (durationSec && l.start > durationSec) out.push({ level: 'error', line: i, message: `Line ${n} starts after the end of the audio (${l.start.toFixed(2)}s).` });
    if (!l.isBackground) { if (l.start < prev) out.push({ level: 'error', line: i, message: `Line ${n} starts before the previous line.` }); prev = Math.max(prev, l.start); }
    if (l.end < l.start) out.push({ level: 'error', line: i, message: `Line ${n} ends before it starts.` });
    l.words.forEach((w, k) => {
      if (w.end < w.start) out.push({ level: 'error', line: i, message: `Line ${n}, word ${k + 1} ends before it starts.` });
      if (k && w.start < l.words[k - 1]!.start) out.push({ level: 'error', line: i, message: `Line ${n}, word ${k + 1} starts before the previous word.` });
      if (!l.estimated && (w.start < l.start - 0.001 || w.end > l.end + 0.001)) out.push({ level: 'warning', line: i, message: `Line ${n}, word ${k + 1} lies outside its line.` });
    });
    if (l.end - l.start > 20) out.push({ level: 'warning', line: i, message: `Line ${n} lasts ${(l.end - l.start).toFixed(0)}s, which is unusually long.` });
  });
  if (!ly.lines.some(isStamped)) out.push({ level: 'warning', message: 'Nothing is timed yet: play the audio and press Enter at the start of each line.' });
  return out;
}

// ── export ──
const two = (n: number) => String(n).padStart(2, '0');
const stamp = (t: number, open = '[', close = ']') => { const c = Math.round(Math.max(0, t) * 100), m = Math.floor(c / 6000); return `${open}${two(m)}:${two(Math.floor((c % 6000) / 100))}.${two(c % 100)}${close}`; };
const prefix = (l: LyricLine) => (l.agent === 'v2' ? 'v2: ' : '');
const bgWrap = (l: LyricLine, s: string) => (l.isBackground ? `[bg: ${s}]` : `${prefix(l)}${s}`);
const stampedLines = (ly: Lyrics) => ly.lines.filter(isStamped).sort((a, b) => a.start - b.start);

/** Plain LRC: one timestamp per line. Duets are written as `v2:` and backing vocals as `[bg: …]` (Freq reads both; other players show them as text). */
export function toLRC(ly: Lyrics): string { return stampedLines(ly).map((l) => `${stamp(l.start)}${bgWrap(l, lineText(l))}`).join('\n') + '\n'; }
/** Enhanced LRC: a `<mm:ss.xx>` tag before every word and one closing tag at the line's end. Lines with only estimated words still export their estimates. */
export function toELRC(ly: Lyrics): string {
  return stampedLines(ly).map((l) => `${stamp(l.start)}${bgWrap(l, `${l.words.map((w, k) => `${stamp(w.start, '<', '>')}${w.text.trimEnd()} ${l.words[k + 1] && l.words[k + 1]!.start - w.end <= 0.005 ? '' : stamp(w.end, '<', '>')}`).join('')}${l.words.length ? '' : stamp(l.end, '<', '>')}`)}`).join('\n') + '\n';
}
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const tt = (n: number) => `${Math.max(0, n).toFixed(3)}s`;
/** TTML with word spans, `ttm:agent` for duets and `ttm:role="x-bg"` for backing vocals (nested in the main line that contains them, else on its own). */
export function toTTML(ly: Lyrics): string {
  const lines = stampedLines(ly), mains = lines.filter((l) => !l.isBackground), used = new Set<LyricLine>();
  const spans = (l: LyricLine) => l.words.map((w) => `<span begin="${tt(w.start)}" end="${tt(w.end)}">${esc(w.text.trimEnd())}</span>`).join(' ');
  const body = mains.map((m) => {
    const bgs = lines.filter((b) => b.isBackground && !used.has(b) && b.start >= m.start && b.start < m.end);
    bgs.forEach((b) => used.add(b));
    return `    <p begin="${tt(m.start)}" end="${tt(Math.max(m.end, ...bgs.map((b) => b.end)))}" ttm:agent="${m.agent}">${spans(m)}${bgs.map((b) => ` <span ttm:role="x-bg">${spans(b)}</span>`).join('')}</p>`;
  });
  const orphans = lines.filter((b) => b.isBackground && !used.has(b)).map((b) => `    <p begin="${tt(b.start)}" end="${tt(b.end)}" ttm:agent="${b.agent}"><span ttm:role="x-bg">${spans(b)}</span></p>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<tt xmlns="http://www.w3.org/ns/ttml" xmlns:ttm="http://www.w3.org/ns/ttml#metadata">\n  <head><metadata><ttm:agent type="person" xml:id="v1"/><ttm:agent type="person" xml:id="v2"/></metadata></head>\n  <body><div>\n${[...body, ...orphans].join('\n')}\n  </div></body>\n</tt>\n`;
}

import { XMLParser } from 'fast-xml-parser';
import { estimateWords } from './estimate';
import type { LyricLine, Lyrics, LyricWord } from './types';

/** Handles `1:23.456`, `83.456s`, `1500ms`, `00:01:23.456` and bare seconds. NaN if unparseable. */
export function parseTime(s: string | undefined): number {
  if (!s) return NaN;
  const v = s.trim();
  let m: RegExpExecArray | null;
  if ((m = /^(\d+(?:\.\d+)?)ms$/.exec(v))) return Number(m[1]) / 1000;
  if ((m = /^(\d+(?:\.\d+)?)s$/.exec(v))) return Number(m[1]);
  if ((m = /^(\d+):(\d+):(\d+(?:\.\d+)?)$/.exec(v))) return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  if ((m = /^(\d+):(\d+(?:\.\d+)?)$/.exec(v))) return Number(m[1]) * 60 + Number(m[2]);
  if (/^\d+(?:\.\d+)?$/.test(v)) return Number(v);
  return NaN;
}

type Node = Record<string, unknown> & { ':@'?: Record<string, string> };
interface Tok { text: string; start?: number; end?: number; bg: boolean }

const tagOf = (n: Node) => Object.keys(n).find((k) => k !== ':@')!;
const kids = (n: Node) => (n[tagOf(n)] as Node[]) ?? [];

function findAll(nodes: Node[], tag: string, out: Node[] = []): Node[] {
  for (const n of nodes) { if (tagOf(n) === '#text') continue; if (tagOf(n) === tag) out.push(n); findAll(kids(n), tag, out); }
  return out;
}
const textOf = (nodes: Node[]): string => nodes.map((n) => (tagOf(n) === '#text' ? String(n['#text']) : textOf(kids(n)))).join('');

function collect(nodes: Node[], bg: boolean, out: Tok[]) {
  for (const n of nodes) {
    const tag = tagOf(n);
    if (tag === '#text') { out.push({ text: String(n['#text']), bg }); continue; }
    if (tag !== 'span') continue;
    const a = n[':@'] ?? {};
    const isBg = bg || a['@_ttm:role'] === 'x-bg';
    const start = parseTime(a['@_begin']), end = parseTime(a['@_end']);
    const hasSpanChild = kids(n).some((c) => tagOf(c) === 'span');
    if (!hasSpanChild && !Number.isNaN(start)) out.push({ text: textOf(kids(n)), start, end: Number.isNaN(end) ? start : end, bg: isBg });
    else collect(kids(n), isBg, out);
  }
}

/** Apple-style TTML (syllable/word timed `<span>`s, `ttm:agent`, `ttm:role="x-bg"`) and plain line-timed TTML. Works in Node and browsers. */
export function parseTTML(xml: string, opts: { source?: string } = {}): Lyrics {
  const doc = new XMLParser({ preserveOrder: true, ignoreAttributes: false, attributeNamePrefix: '@_', trimValues: false, parseTagValue: false, processEntities: true }).parse(xml) as Node[];
  const ps = findAll(doc, 'p');
  if (!ps.length) throw new Error('No lyrics lines found in TTML');

  const agentIds: string[] = [];
  const agentOf = (id?: string): 'v1' | 'v2' => { if (!id) return 'v1'; if (!agentIds.includes(id)) agentIds.push(id); return agentIds.indexOf(id) === 0 ? 'v1' : 'v2'; };

  const lines: LyricLine[] = [];
  let anyWordTiming = false;
  for (const p of ps) {
    const a = p[':@'] ?? {};
    const agent = agentOf(a['@_ttm:agent']);
    const toks: Tok[] = [];
    collect(kids(p), false, toks);
    const timed = toks.some((t) => t.start !== undefined);
    const pStart = parseTime(a['@_begin']), pEnd = parseTime(a['@_end']);

    if (!timed) {
      const text = toks.map((t) => t.text).join('').replace(/\s+/g, ' ').trim();
      if (!text || Number.isNaN(pStart)) continue;
      const end = Number.isNaN(pEnd) ? pStart + 3 : pEnd;
      lines.push({ start: pStart, end, agent, isBackground: false, words: estimateWords(text, pStart, end), estimated: true });
      continue;
    }
    anyWordTiming = true;
    for (const bg of [false, true]) {
      const words: LyricWord[] = [];
      for (const t of toks.filter((x) => x.bg === bg)) {
        if (t.start === undefined) { // whitespace between spans = a word gap
          const prev = words.at(-1);
          if (prev && t.text.length && !/\s$/.test(prev.text)) prev.text += t.text.trim() ? t.text : ' ';
          else if (prev && t.text.trim()) prev.text += t.text;
        } else words.push({ text: t.text, start: t.start, end: t.end! });
      }
      if (!words.length) continue;
      words[words.length - 1]!.text = words[words.length - 1]!.text.trimEnd();
      const start = words[0]!.start, end = Math.max(...words.map((w) => w.end));
      lines.push({ start: !bg && !Number.isNaN(pStart) ? Math.min(pStart, start) : start, end: !bg && !Number.isNaN(pEnd) ? Math.max(pEnd, end) : end, agent, isBackground: bg, words });
    }
  }
  lines.sort((a, b) => a.start - b.start);
  if (!lines.length) throw new Error('No timed lyrics lines found in TTML');
  return { type: anyWordTiming ? 'word' : 'line', source: opts.source ?? 'TTML', syncQuality: anyWordTiming ? 'word' : 'estimated', lines };
}

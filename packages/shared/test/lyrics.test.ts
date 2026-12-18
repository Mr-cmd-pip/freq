import { describe, expect, it } from 'vitest';
import { estimateWords, lineText, parseLRC, parseLyrics, parseTime, parseTTML, plainToStatic } from '../src';

describe('estimateWords', () => {
  it('splits duration by character weight, contiguous, exact bounds, trailing spaces kept', () => {
    const w = estimateWords('a bbb cc', 10, 16);               // weights 1,3,2 over 6s
    expect(w.map((x) => x.text)).toEqual(['a ', 'bbb ', 'cc']);
    expect(w.map((x) => [x.start, x.end])).toEqual([[10, 11], [11, 14], [14, 16]]);
  });
  it('ignores punctuation weight, handles empty text and zero duration', () => {
    expect(estimateWords('', 0, 5)).toEqual([]);
    const w = estimateWords('Hi!!! you', 0, 0);
    expect(w.every((x) => x.start === 0 && x.end === 0)).toBe(true);
    expect(estimateWords('ab ...', 0, 3)[1]!.end - estimateWords('ab ...', 0, 3)[1]!.start).toBeCloseTo(1); // "..." weight min 1 vs "ab" 2
  });
});

describe('parseLRC', () => {
  it('parses lines, 2- and 3-digit fractions, ignores metadata, flags estimated words', () => {
    const l = parseLRC('[ar:Someone]\n[ti:Song]\n[00:12.50]Hello world\n[00:15.250]Second line\n', { durationSec: 30 });
    expect(l.type).toBe('line'); expect(l.syncQuality).toBe('estimated');
    expect(l.lines.map((x) => x.start)).toEqual([12.5, 15.25]);
    expect(l.lines[0]!.estimated).toBe(true);
    expect(lineText(l.lines[0]!)).toBe('Hello world');
    expect(l.lines[0]!.words).toHaveLength(2);
  });
  it('expands several timestamps on one line and sorts', () => {
    const l = parseLRC('[00:45.00][00:12.00]Chorus\n[00:20.00]Verse');
    expect(l.lines.map((x) => [x.start, lineText(x)])).toEqual([[12, 'Chorus'], [20, 'Verse'], [45, 'Chorus']]);
  });
  it('applies [offset:] (positive = earlier)', () => {
    expect(parseLRC('[offset:+500]\n[00:10.00]x').lines[0]!.start).toBeCloseTo(9.5);
    expect(parseLRC('[offset:-250]\n[00:10.00]x').lines[0]!.start).toBeCloseTo(10.25);
  });
  it('line end = next start, capped so instrumental gaps stay empty; last line uses duration', () => {
    const l = parseLRC('[00:10.00]Short\n[00:40.00]Last line here', { durationSec: 42 });
    expect(l.lines[0]!.end).toBeLessThan(14);             // capped, not 40
    expect(l.lines[0]!.end).toBeGreaterThanOrEqual(12.5);
    expect(l.lines[1]!.end).toBe(42);                      // cap (~2.5s) > remaining duration 2s -> duration wins
  });
  it('an empty timestamp ends the previous line and produces no line', () => {
    const l = parseLRC('[00:10.00]Sing along now please\n[00:11.00]\n[00:20.00]Next');
    expect(l.lines).toHaveLength(2);
    expect(l.lines[0]!.end).toBeLessThanOrEqual(11);
  });
  it('Enhanced LRC: word tags give real word timing', () => {
    const l = parseLRC('[00:10.00]<00:10.00>Hello <00:10.50>big <00:11.00>world <00:11.80>\n[00:13.00]<00:13.00>Next <00:13.40>one');
    expect(l.type).toBe('word'); expect(l.syncQuality).toBe('word');
    expect(l.lines[0]!.estimated).toBeUndefined();
    expect(l.lines[0]!.words.map((w) => [w.text, w.start, w.end])).toEqual([['Hello ', 10, 10.5], ['big ', 10.5, 11], ['world', 11, 11.8]]);
    expect(l.lines[0]!.end).toBe(11.8);
    expect(lineText(l.lines[1]!)).toBe('Next one');
  });
  it('v1:/v2: agents and background vocals', () => {
    const l = parseLRC('[00:01.00]v1: Left side\n[00:04.00]v2: Right side\n[00:07.00](oh yeah)\n[00:09.00][bg: ooh]');
    expect(l.lines.map((x) => [x.agent, x.isBackground])).toEqual([['v1', false], ['v2', false], ['v1', true], ['v1', true]]);
    expect(lineText(l.lines[0]!)).toBe('Left side');
  });
  it('returns an empty list, not a crash, for junk', () => { expect(parseLRC('nothing here').lines).toEqual([]); });
});

describe('parseTime', () => {
  it.each([['1:23.456', 83.456], ['83.456s', 83.456], ['00:01:23.456', 83.456], ['1500ms', 1.5], ['2', 2], ['1:00:00', 3600]])('%s', (s, v) => expect(parseTime(s)).toBeCloseTo(v));
  it('NaN for garbage', () => { expect(parseTime('abc')).toBeNaN(); expect(parseTime(undefined)).toBeNaN(); });
});

const TTML = `<?xml version="1.0"?>
<tt xmlns="http://www.w3.org/ns/ttml" xmlns:ttm="http://www.w3.org/ns/ttml#metadata" xmlns:itunes="http://music.apple.com/lyric-ttml-internal">
 <head><metadata><ttm:agent type="person" xml:id="v1"/><ttm:agent type="person" xml:id="v2"/></metadata></head>
 <body><div>
  <p begin="0:05.000" end="0:08.000" ttm:agent="v1"><span begin="0:05.000" end="0:05.500">Hel</span><span begin="0:05.500" end="0:06.000">lo</span> <span begin="0:06.000" end="0:07.000">there</span> <span ttm:role="x-bg"><span begin="0:07.000" end="0:07.800">(echo)</span></span></p>
  <p begin="83.5s" end="86.0s" ttm:agent="v2"><span begin="83.5s" end="84.5s">Right</span>
     <span begin="84.5s" end="86.0s">side</span></p>
  <p begin="00:01:30.000" end="00:01:33.000">Only line timing here</p>
 </div></body></tt>`;

describe('parseTTML', () => {
  const l = parseTTML(TTML, { source: 'test' });
  it('word-timed with syllables, agents and x-bg split into its own line', () => {
    expect(l.type).toBe('word'); expect(l.source).toBe('test');
    const [a, bg, b, c] = l.lines;
    expect(lineText(a!)).toBe('Hello there');
    expect(a!.words.map((w) => w.text)).toEqual(['Hel', 'lo ', 'there']);   // syllables stay glued, spaces only between words
    expect(a).toMatchObject({ agent: 'v1', isBackground: false, start: 5, end: 8 });
    expect(bg).toMatchObject({ agent: 'v1', isBackground: true, start: 7, end: 7.8 });
    expect(lineText(bg!)).toBe('(echo)');
    expect(b).toMatchObject({ agent: 'v2', start: 83.5, end: 86 });
    expect(lineText(b!)).toBe('Right side');
    expect(c).toMatchObject({ start: 90, end: 93, estimated: true });      // hh:mm:ss.fff; line-only p -> estimated words
    expect(c!.words.length).toBe(4);
  });
  it('throws a clear error without <p> lines', () => { expect(() => parseTTML('<tt><body/></tt>')).toThrow(/No lyrics/); });
});

describe('plain + auto-detect', () => {
  it('plainToStatic keeps blank lines', () => {
    const s = plainToStatic('one\n\ntwo');
    expect(s).toMatchObject({ type: 'static', syncQuality: 'none' });
    expect(s.lines.map((x) => x.words.length)).toEqual([1, 0, 1]);
  });
  it('parseLyrics picks the parser', () => {
    expect(parseLyrics(TTML).type).toBe('word');
    expect(parseLyrics('[00:01.00]hi').type).toBe('line');
    expect(parseLyrics('just words').type).toBe('static');
  });
});

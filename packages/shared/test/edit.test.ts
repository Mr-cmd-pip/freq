import { describe, expect, it } from 'vitest';
import { insertLine, isStamped, lineText, parseLRC, parseTTML, plainToStatic, removeLine, retime, setLineStart, setLineText, setWordTime, shiftAll, toEditable, toELRC, toLRC, toTTML, UNSET, validate } from '../src';

const sample = parseLRC('[00:05.00]one two three\n[00:09.50]v2: four five\n[00:12.00][bg: echo]\n[00:15.00]six', { durationSec: 30 });

describe('studio editing', () => {
  it('plain text becomes unstamped lines; stamping them times and re-spreads words', () => {
    let ly = toEditable(plainToStatic('alpha beta\n\ngamma'));
    expect(ly.lines.map((l) => l.start)).toEqual([UNSET, UNSET]); expect(ly.syncQuality).toBe('none');
    ly = setLineStart(ly, 0, 2, 20); ly = setLineStart(ly, 1, 6, 20);
    expect(ly.lines[0]).toMatchObject({ start: 2, end: 4.5 }); expect(ly.lines[0]!.words.map((w) => w.text.trim())).toEqual(['alpha', 'beta']);
    expect(ly.syncQuality).toBe('estimated');
  });
  it('moving a hand-timed line keeps its word spacing; editing its text discards the hand timing', () => {
    let ly = setWordTime(sample, 0, 1, 6, 7);
    expect(ly.lines[0]!.estimated).toBe(false); expect(ly.syncQuality).toBe('word');
    const before = ly.lines[0]!.words.map((w) => w.end - w.start);
    ly = setLineStart(ly, 0, 8); expect(ly.lines[0]!.words.map((w) => +(w.end - w.start).toFixed(3))).toEqual(before.map((x) => +x.toFixed(3)));
    ly = setLineText(ly, 0, 'new text here'); expect(ly.lines[0]!.estimated).toBe(true);
  });
  it('global offset shifts every stamped line and never goes below zero', () => {
    expect(shiftAll(sample, 1).lines[0]!.start).toBeCloseTo(6); expect(shiftAll(sample, -50).lines[0]!.start).toBe(0);
    expect(shiftAll(sample, -50).lines[3]!.start).toBeCloseTo(10);   // the spacing is preserved
  });
  it('insert/remove keep things consistent', () => { const ly = insertLine(sample, 1, 'extra'); expect(isStamped(ly.lines[1]!)).toBe(false); expect(removeLine(ly, 1).lines.length).toBe(sample.lines.length); });
  it('word edits are clamped to stay ordered', () => { const ly = setWordTime(sample, 0, 1, 0, 0.1); expect(ly.lines[0]!.words[1]!.start).toBeGreaterThanOrEqual(ly.lines[0]!.words[0]!.end); });
});

describe('validation', () => {
  it('flags unstamped, out-of-order, after-the-end and backwards words', () => {
    const bad = toEditable(plainToStatic('a\nb\nc'));
    bad.lines[0]!.start = 10; bad.lines[0]!.end = 11; bad.lines[1]!.start = 5; bad.lines[1]!.end = 4;
    const msgs = validate(bad, 8).map((i) => i.message).join('|');
    expect(msgs).toMatch(/after the end of the audio/); expect(msgs).toMatch(/before the previous line/); expect(msgs).toMatch(/ends before it starts/); expect(msgs).toMatch(/no timestamp/);
  });
  it('a clean document has no issues', () => expect(validate(sample, 30)).toEqual([]));
});

describe('export round trips', () => {
  const same = (a: typeof sample, b: typeof sample) => expect(b.lines.map((l) => [lineText(l), l.agent, l.isBackground, +l.start.toFixed(2)])).toEqual(a.lines.map((l) => [lineText(l), l.agent, l.isBackground, +l.start.toFixed(2)]));
  it('LRC keeps text, time, duet and backing flags', () => same(sample, parseLRC(toLRC(sample), { durationSec: 30 })));
  it('Enhanced LRC keeps word timings', () => {
    const w = setWordTime(setWordTime(sample, 0, 1, 6, 7), 0, 2, 7.2, 8), back = parseLRC(toELRC(w), { durationSec: 30 });
    same(w, back); expect(back.lines[0]!.words[1]).toMatchObject({ start: 6, end: 7 }); expect(back.syncQuality).toBe('word');
  });
  it('TTML keeps text, agents, backing vocals and word timings', () => {
    const w = setWordTime(sample, 0, 1, 6, 7), back = parseTTML(toTTML(w));
    same({ ...w, lines: w.lines.filter((l) => !l.isBackground || true) } as never, back as never);
    expect(back.lines[0]!.words[1]).toMatchObject({ start: 6, end: 7 });
  });
  it('unstamped lines are not exported, and special characters survive TTML', () => {
    const ly = insertLine(setLineText(sample, 0, 'Tom & <Jerry>'), 4, 'later');
    expect(toLRC(ly)).not.toContain('later'); expect(lineText(parseTTML(toTTML(ly)).lines[0]!)).toBe('Tom & <Jerry>');
  });
  it('retime on an empty document is safe', () => expect(retime(toEditable(plainToStatic(''))).lines).toEqual([]));
});

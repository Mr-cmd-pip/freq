import { describe, expect, it } from 'vitest';
import { buckets, classify, recordable, summarize, toCsv, toEvent, type ListenEvent, type Track } from '../src';

const tr = (o: Partial<Track> = {}) => ({ id: 'jamendo:1', provider: 'jamendo', title: 'Song', artists: [{ name: 'A' }], album: { title: 'Alb' }, durationMs: 200_000, playback: { kind: 'full', url: 'u' }, attribution: { provider: 'jamendo', label: 'J' }, ...o }) as Track;
const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime();
const ev = (o: Partial<ListenEvent> = {}): ListenEvent => ({ t: at(2026, 3, 2), trackId: 'jamendo:1', title: 'Song', artists: ['A'], album: 'Alb', provider: 'jamendo', ms: 100_000, dur: 200_000, kind: 'play', done: false, ...o });

describe('rules', () => {
  it('under 5 s is discarded, up to the threshold is a skip, then a play', () => {
    expect(classify(4_999, 200_000)).toBe('discard'); expect(classify(20_000, 200_000)).toBe('skip'); expect(classify(30_000, 200_000)).toBe('play');
    expect(classify(60_000, 100_000)).toBe('play'); expect(classify(29_999, 100_000)).toBe('skip');   // half of 100 s is 50 s, but the cap is 30 s
  });
  it('short tracks need half their length, never less than 5 s', () => { expect(classify(5_000, 12_000)).toBe('skip'); expect(classify(6_000, 12_000)).toBe('play'); expect(classify(5_000, 40_000)).toBe('skip'); expect(classify(5_000, 6_000)).toBe('play'); });
  it('never records Spotify, the demo or previews/clips; local files of any length count', () => {
    expect(recordable(tr({ provider: 'spotify' }))).toBe(false); expect(recordable(tr({ provider: 'demo' }))).toBe(false);
    expect(recordable(tr({ durationMs: 30_000 }))).toBe(false); expect(recordable(tr({ provider: 'local', durationMs: 12_000 }))).toBe(true);
    expect(toEvent(tr({ provider: 'spotify' }), 1, 200_000)).toBeNull(); expect(toEvent(tr(), 1, 2_000)).toBeNull();
  });
  it('listened time is capped at the track length and "done" means 90%', () => {
    const e = toEvent(tr({ durationMs: 100_000 }), 1, 500_000)!; expect(e.ms).toBe(100_000); expect(e.done).toBe(true);
    expect(toEvent(tr(), 1, 60_000)!.done).toBe(false);
  });
});

describe('summaries', () => {
  const evs = [ev(), ev({ t: at(2026, 3, 2, 21), ms: 200_000, done: true }), ev({ t: at(2026, 3, 3, 21), trackId: 'jamendo:2', title: 'Other', artists: ['B', 'A'], album: undefined, genres: ['rock'] }),
    ev({ trackId: 'jamendo:3', kind: 'skip', ms: 8_000 }), ev({ t: at(2025, 1, 1), ms: 50_000 })];
  const s = summarize(evs, at(2026, 1, 1), at(2026, 12, 1));
  it('counts plays, skips and time only from plays', () => { expect(s.plays).toBe(3); expect(s.skips).toBe(1); expect(s.ms).toBe(400_000); expect(s.distinctTracks).toBe(2); });
  it('ranks artists (all credited), tracks, albums, and reports genre coverage', () => {
    expect(s.artists.map((a) => [a.name, a.plays])).toEqual([['A', 3], ['B', 1]]); expect(s.tracks[0]).toMatchObject({ name: 'Song', plays: 2 });
    expect(s.albums).toHaveLength(1); expect(s.genres).toEqual([{ name: 'rock', plays: 1, ms: 100_000 }]); expect(s.genrePlays).toBe(1);
  });
  it('buckets by local hour, weekday and day', () => { expect(s.hours[12]).toBe(100_000); expect(s.hours[21]).toBe(300_000); expect(s.days.map((d) => d.day)).toEqual(['2026-03-02', '2026-03-03']); expect(s.weekdays.reduce((a, b) => a + b)).toBe(400_000); });
  it('refuses to claim rankings on thin history, and says how many plays are missing', () => { const t = summarize(evs.slice(0, 2), 0, Date.now() * 2); expect(t.enough).toBe(false); expect(t.playsNeeded).toBe(3); });
  it('empty input is all zeros, no invented values', () => { const e = summarize([], 0, 1); expect(e).toMatchObject({ plays: 0, ms: 0, firstAt: null, artists: [], genres: [] }); });
  it('weekly and monthly buckets keep empty periods as real zeros; a top artist needs 3+ plays', () => {
    const w = buckets(evs, 'week', at(2026, 3, 4), 3), m = buckets(evs, 'month', at(2026, 3, 4), 3);
    expect(w).toHaveLength(3); expect(w[2]).toMatchObject({ plays: 3, ms: 400_000, topArtist: 'A' }); expect(w[0]!.plays).toBe(0);
    expect(m[2]!.plays).toBe(3); expect(m[1]!.ms).toBe(0); expect(m[1]!.topArtist).toBeUndefined();
  });
  it('CSV escapes quotes and has a header', () => { const c = toCsv([ev({ title: 'Say "hi", ok' })]); expect(c.split('\n')[0]).toContain('started_at'); expect(c).toContain('"Say ""hi"", ok"'); });
});

import { describe, expect, it } from 'vitest';
import { buildReplay, chaptersOf, periodFor, periodsWithListening, REPLAY_MIN_PLAYS, sampleEvents, type ListenEvent } from '../src';

const at = (y: number, m: number, d: number, h = 20) => new Date(y, m - 1, d, h).getTime();
const ev = (o: Partial<ListenEvent> = {}): ListenEvent => ({ t: at(2026, 3, 2), trackId: 'j:1', title: 'Song', artists: ['A'], album: 'Alb', provider: 'jamendo', ms: 180_000, dur: 200_000, kind: 'play', done: true, ...o });
const many = (n: number, f: (i: number) => Partial<ListenEvent> = () => ({})) => Array.from({ length: n }, (_, i) => ev({ t: at(2026, 3, 1 + (i % 28), 20), ...f(i) }));
const March = periodFor('month', at(2026, 3, 15));

describe('replay', () => {
  it('periods: month/year bounds, labels and which periods have listening', () => {
    expect(March.from).toBe(at(2026, 3, 1, 0)); expect(March.to).toBe(at(2026, 4, 1, 0)); expect(periodFor('year', at(2026, 6, 1)).to).toBe(at(2027, 1, 1, 0));
    expect(periodsWithListening([ev(), ev({ t: at(2026, 1, 5) }), ev({ t: at(2026, 1, 9), kind: 'skip' })], 'month').map((p) => p.key)).toEqual(['m2026-3', 'm2026-1']);
  });
  it('refuses to build a recap from thin history', () => {
    const r = buildReplay(many(REPLAY_MIN_PLAYS - 1), March); expect(r).toEqual({ ok: false, plays: REPLAY_MIN_PLAYS - 1, needed: REPLAY_MIN_PLAYS });
    expect(buildReplay(many(30), periodFor('month', at(2026, 5, 1))).ok).toBe(false);          // nothing in May
  });
  it('totals, rankings, habits come only from the period', () => {
    const r = buildReplay([...many(20, (i) => ({ trackId: `j:${i % 2}`, title: `T${i % 2}`, artists: [i % 4 ? 'A' : 'B'] })), ev({ t: at(2026, 2, 3), artists: ['Old'] })], March);
    if (!r.ok) throw new Error('expected a recap'); const x = r.replay;
    expect(x.plays).toBe(20); expect(x.minutes).toBe(60); expect(x.artists[0]!.name).toBe('A'); expect(x.artists.map((a) => a.name)).not.toContain('Old');
    expect(x.band.band).toBe('evening'); expect(x.band.title).toBe('An evening listener'); expect(x.finishedShare).toBe(1);
  });
  it('milestones are only emitted when literally true', () => {
    const none = buildReplay(many(12, (i) => ({ t: at(2026, 3, 1 + i * 2, 20), trackId: `j:${i}`, title: `T${i}`, artists: [`X${i}`] })), March);
    if (!none.ok) throw new Error('x'); expect(none.replay.milestones.map((m) => m.id)).toEqual([]);     // no streak, no repeats, no thresholds crossed
    const streaky = buildReplay(many(12, (i) => ({ t: at(2026, 3, 1 + (i % 4), 20) })), March);
    if (!streaky.ok) throw new Error('x'); expect(streaky.replay.milestones.map((m) => m.id)).toEqual(expect.arrayContaining(['streak', 'repeat']));
    const hours = buildReplay([...many(10, (i) => ({ t: at(2026, 2, 1 + i), ms: 3_500_000 })), ...many(12, (i) => ({ ms: 3_500_000, t: at(2026, 3, 1 + i) }))], March);
    if (!hours.ok) throw new Error('x'); expect(hours.replay.milestones.some((m) => m.id === 'hours-10')).toBe(true);   // 9.7 h before, 21.8 h after
  });
  it('chapters drop sections the data cannot support', () => {
    const r = buildReplay(many(12, (i) => ({ t: at(2026, 3, 1 + i * 2, 20), trackId: `j:${i}`, title: `T${i}`, artists: [`X${i}`] })), March);
    if (!r.ok) throw new Error('x'); expect(chaptersOf(r.replay)).toEqual(['intro', 'minutes', 'artists', 'tracks', 'habits', 'outro']);
    const g = buildReplay(many(12, () => ({ genres: ['rock'] })), March); if (!g.ok) throw new Error('x');
    expect(chaptersOf(g.replay)).toContain('genres'); expect(chaptersOf(g.replay)).toContain('milestones');
  });
  it('sample data builds a recap for the current month and is clearly marked by provider', () => {
    const now = at(2026, 3, 28), ev2 = sampleEvents(now); expect(ev2.every((e) => e.provider === 'sample')).toBe(true);
    const r = buildReplay(ev2, periodFor('month', now)); expect(r.ok).toBe(true);
  });
});

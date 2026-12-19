import { dayKey, summarize, type ListenEvent, type Ranked } from './insights';

/**
 * Freq Replay: a recap of one month or one year, built only from real listening events. Pure and unit-tested.
 * Nothing is invented: a chapter exists only if the data supports it, and a period with too little listening gets no recap.
 */
export const REPLAY_MIN_PLAYS = 10;
export type ReplayKind = 'month' | 'year';
export interface Period { kind: ReplayKind; from: number; to: number; label: string; key: string }

export const periodFor = (kind: ReplayKind, at: number): Period => {
  const d = new Date(at);
  if (kind === 'year') { const from = new Date(d.getFullYear(), 0, 1), to = new Date(d.getFullYear() + 1, 0, 1); return { kind, from: +from, to: +to, label: String(d.getFullYear()), key: `y${d.getFullYear()}` }; }
  const from = new Date(d.getFullYear(), d.getMonth(), 1), to = new Date(d.getFullYear(), d.getMonth() + 1, 1);
  return { kind, from: +from, to: +to, label: from.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }), key: `m${d.getFullYear()}-${d.getMonth() + 1}` };
};
/** Periods that contain at least one counted play, newest first. */
export function periodsWithListening(events: ListenEvent[], kind: ReplayKind): Period[] {
  const m = new Map<string, Period>();
  for (const e of events) if (e.kind === 'play') { const p = periodFor(kind, e.t); m.set(p.key, p); }
  return [...m.values()].sort((a, b) => b.from - a.from);
}

export type Band = 'morning' | 'afternoon' | 'evening' | 'night';
export const bandOf = (h: number): Band => (h >= 5 && h < 12 ? 'morning' : h >= 12 && h < 17 ? 'afternoon' : h >= 17 && h < 22 ? 'evening' : 'night');
const BAND_TITLE: Record<Band, string> = { morning: 'A morning listener', afternoon: 'An afternoon listener', evening: 'An evening listener', night: 'A night listener' };
const WEEKDAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export interface Milestone { id: string; text: string }
export interface Replay {
  period: Period; minutes: number; plays: number; distinctTracks: number; activeDays: number; skips: number;
  artists: Ranked[]; tracks: Array<Ranked & { artist: string; id: string; local: boolean }>;
  genres: Ranked[]; genrePlays: number;
  hours: number[]; band: { band: Band; title: string; share: number }; busiestWeekday: { name: string; ms: number } | null;
  finishedShare: number; longestStreak: number; biggestDay: { day: string; minutes: number } | null;
  milestones: Milestone[];
  /** Artists whose local-file origin means their name came from a file the listener owns. */
  localArtists: string[];
}
export type ReplayResult = { ok: true; replay: Replay } | { ok: false; plays: number; needed: number };

function streak(days: string[]): number {
  const s = [...new Set(days)].sort(); let best = 0, run = 0, prev = NaN;
  for (const d of s) { const t = Date.parse(`${d}T00:00:00Z`) / 86_400_000; run = t - prev === 1 ? run + 1 : 1; prev = t; best = Math.max(best, run); }
  return best;
}

export function buildReplay(all: ListenEvent[], period: Period): ReplayResult {
  const s = summarize(all, period.from, period.to, 5), plays = s.plays;
  if (plays < REPLAY_MIN_PLAYS) return { ok: false, plays, needed: REPLAY_MIN_PLAYS };
  const inP = all.filter((e) => e.t >= period.from && e.t < period.to && e.kind === 'play');
  const totalMs = s.ms, bandMs: Record<Band, number> = { morning: 0, afternoon: 0, evening: 0, night: 0 };
  s.hours.forEach((ms, h) => (bandMs[bandOf(h)] += ms));
  const band = (Object.keys(bandMs) as Band[]).sort((a, b) => bandMs[b] - bandMs[a])[0]!;
  const wdMax = Math.max(...s.weekdays), wd = s.weekdays.indexOf(wdMax);
  const dayMs = s.days.slice().sort((a, b) => b.ms - a.ms)[0];
  const days = inP.map((e) => dayKey(e.t)), run = streak(days);
  const finished = inP.filter((e) => e.done).length / plays;

  // Milestones: only ones that are literally true.
  const ms: Milestone[] = [];
  const before = all.filter((e) => e.t < period.from && e.kind === 'play'), beforeMs = before.reduce((n, e) => n + e.ms, 0);
  for (const h of [10, 25, 50, 100, 250, 500, 1000]) if (beforeMs < h * 3_600_000 && beforeMs + totalMs >= h * 3_600_000) ms.push({ id: `hours-${h}`, text: `You passed ${h} hours of listening on Freq` });
  for (const n of [100, 250, 500, 1000, 5000]) if (before.length < n && before.length + plays >= n) ms.push({ id: `plays-${n}`, text: `Your ${n}th play happened this ${period.kind}` });
  if (run >= 3) ms.push({ id: 'streak', text: `${run} days in a row with something playing` });
  const top = s.tracks[0]; if (top && top.plays >= 3) ms.push({ id: 'repeat', text: `“${top.name}” was on ${top.plays} times` });
  const seenBefore = new Set(before.flatMap((e) => e.artists));
  const fresh = s.artists.filter((a) => !seenBefore.has(a.name) && a.plays >= 2);
  if (before.length >= REPLAY_MIN_PLAYS && fresh.length) ms.push({ id: 'new-artist', text: `New in your rotation: ${fresh.slice(0, 2).map((a) => a.name).join(' and ')}` });
  if (finished >= 0.8 && plays >= 20) ms.push({ id: 'finisher', text: `You listened to the end ${Math.round(finished * 100)}% of the time` });

  const localIds = new Set(inP.filter((e) => e.provider === 'local').map((e) => e.trackId));
  return { ok: true, replay: {
    period, minutes: Math.round(totalMs / 60_000), plays, distinctTracks: s.distinctTracks, activeDays: s.days.length, skips: s.skips,
    artists: s.artists, tracks: s.tracks.map((t) => ({ ...t, local: localIds.has(t.id) })), genres: s.genres.slice(0, 3), genrePlays: s.genrePlays,
    hours: s.hours, band: { band, title: BAND_TITLE[band], share: totalMs ? bandMs[band] / totalMs : 0 },
    busiestWeekday: wdMax > 0 ? { name: WEEKDAY[wd]!, ms: wdMax } : null, finishedShare: finished, longestStreak: run,
    biggestDay: dayMs ? { day: dayMs.day, minutes: Math.round(dayMs.ms / 60_000) } : null, milestones: ms,
    localArtists: [...new Set(inP.filter((e) => e.provider === 'local').flatMap((e) => e.artists))],
  } };
}

export type ChapterId = 'intro' | 'minutes' | 'artists' | 'tracks' | 'genres' | 'habits' | 'milestones' | 'outro';
/** The chapters this recap actually has. Genres need at least 3 tagged plays; milestones need at least one true milestone. */
export function chaptersOf(r: Replay): ChapterId[] {
  const c: ChapterId[] = ['intro', 'minutes', 'artists', 'tracks'];
  if (r.genres.length && r.genrePlays >= 3) c.push('genres');
  c.push('habits');
  if (r.milestones.length) c.push('milestones');
  c.push('outro');
  return c;
}

/** Sample listening for previewing Replay before there is real history. Deterministic, and always shown labelled as sample data. */
export function sampleEvents(now: number): ListenEvent[] {
  const artists = ['Test Signal', 'Paper Lanterns', 'Night Bus', 'Hollow Pines'], genres = [['electronic'], ['pop', 'rock'], ['ambient'], ['folk']];
  const out: ListenEvent[] = []; let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const base = new Date(now); base.setDate(1); base.setHours(0, 0, 0, 0);
  for (let d = 0; d < 27; d++) for (let k = 0; k < 2 + Math.floor(rnd() * 3); k++) {
    const a = Math.floor(rnd() ** 1.6 * artists.length), n = Math.floor(rnd() * 3), day = new Date(base); day.setDate(1 + d); day.setHours(rnd() < 0.7 ? 20 + Math.floor(rnd() * 3) : 9 + Math.floor(rnd() * 8), 0, 0, 0);
    const dur = 150_000 + Math.floor(rnd() * 100_000), done = rnd() < 0.8;
    out.push({ t: day.getTime() + k * 600_000, trackId: `sample:${a}:${n}`, title: `Sample Song ${a * 3 + n + 1}`, artists: [artists[a]!], album: `Sample Album ${a + 1}`, genres: genres[a], provider: 'sample', ms: done ? dur : Math.floor(dur * 0.6), dur, kind: 'play', done });
  }
  return out;
}

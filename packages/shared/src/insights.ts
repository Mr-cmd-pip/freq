import type { Track } from './types';

/**
 * Listening statistics: what counts as listening, and how events become numbers. Pure and unit-tested.
 * Events are recorded and stored on the listener's own device; nothing here talks to a server.
 */
export interface ListenEvent {
  /** Start time, ms since epoch. */
  t: number;
  trackId: string; title: string; artists: string[]; album?: string; genres?: string[]; provider: string;
  /** Time actually spent listening (wall clock while playing), ms. Never more than the track's length. */
  ms: number;
  /** Track length, ms. */
  dur: number;
  kind: 'play' | 'skip';
  /** Listened to (nearly) the end. */
  done: boolean;
}

export const RULES = {
  /** Under this, it was an accidental tap or a scrub through the queue: not recorded at all. */
  discardBelowMs: 5_000,
  /** A play needs min(30 s, half the track), and at least the discard floor. */
  playMs: 30_000, playFraction: 0.5,
  /** Counted as listened to the end. */
  doneFraction: 0.9,
  /** Tracks this short are previews/clips, not listening. */
  previewMaxMs: 31_000,
  /** Rankings and patterns need this many plays in the chosen range before they are shown. */
  minPlaysForRankings: 5,
} as const;

/** Spotify content can't be kept or turned into statistics (its terms); the synthetic demo is not listening. */
export const recordable = (t: Pick<Track, 'provider' | 'durationMs'>): boolean =>
  t.provider !== 'spotify' && t.provider !== 'demo' && (t.provider === 'local' || t.durationMs > RULES.previewMaxMs);

export function classify(listenedMs: number, durMs: number): 'discard' | 'skip' | 'play' {
  if (listenedMs < RULES.discardBelowMs) return 'discard';
  return listenedMs >= Math.max(RULES.discardBelowMs, Math.min(RULES.playMs, durMs * RULES.playFraction)) ? 'play' : 'skip';
}

/** Turn a finished stretch of playback into an event, or null if it doesn't count. */
export function toEvent(track: Track, startedAt: number, listenedMs: number): ListenEvent | null {
  if (!recordable(track)) return null;
  const dur = Math.max(0, track.durationMs), ms = Math.round(dur > 0 ? Math.min(listenedMs, dur) : listenedMs), kind = classify(ms, dur || ms * 2);
  if (kind === 'discard') return null;
  return { t: startedAt, trackId: track.id, title: track.title, artists: track.artists.map((a) => a.name).filter(Boolean), album: track.album?.title, genres: track.genres?.length ? track.genres : undefined, provider: track.provider, ms, dur, kind, done: dur > 0 && ms >= dur * RULES.doneFraction };
}

export type RangeId = '7d' | '30d' | '90d' | '1y' | 'all';
export const RANGES: Array<[RangeId, string]> = [['7d', 'Last 7 days'], ['30d', 'Last 30 days'], ['90d', 'Last 90 days'], ['1y', 'Last year'], ['all', 'All time']];
const DAY = 86_400_000;
export const rangeStart = (r: RangeId, now: number) => (r === 'all' ? 0 : now - { '7d': 7, '30d': 30, '90d': 90, '1y': 365 }[r] * DAY);

export interface Ranked { name: string; plays: number; ms: number }
export interface Summary {
  plays: number; skips: number; ms: number; distinctTracks: number; firstAt: number | null;
  /** True when there is enough history to show rankings and patterns. */
  enough: boolean; playsNeeded: number;
  artists: Ranked[]; tracks: Array<Ranked & { artist: string; id: string }>; albums: Array<Ranked & { artist: string }>;
  hours: number[]; weekdays: number[]; days: Array<{ day: string; ms: number }>;
  genres: Ranked[]; genrePlays: number;
}

const top = <T extends Ranked>(m: Map<string, T>, n: number) => [...m.values()].sort((a, b) => b.plays - a.plays || b.ms - a.ms || a.name.localeCompare(b.name)).slice(0, n);
export const dayKey = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** Everything the dashboard shows, for events in [from, to). Local time for hours, weekdays and days. */
export function summarize(events: ListenEvent[], from: number, to: number, topN = 10): Summary {
  const inRange = events.filter((e) => e.t >= from && e.t < to), plays = inRange.filter((e) => e.kind === 'play');
  const artists = new Map<string, Ranked>(), tracks = new Map<string, Ranked & { artist: string; id: string }>(), albums = new Map<string, Ranked & { artist: string }>(), genres = new Map<string, Ranked>();
  const hours = Array(24).fill(0) as number[], weekdays = Array(7).fill(0) as number[], byDay = new Map<string, number>();
  let genrePlays = 0;
  const bump = <T extends Ranked>(m: Map<string, T>, k: string, mk: () => T, e: ListenEvent) => { const r = m.get(k) ?? mk(); r.plays++; r.ms += e.ms; m.set(k, r); };
  for (const e of plays) {
    for (const a of new Set(e.artists)) bump(artists, a, () => ({ name: a, plays: 0, ms: 0 }), e);
    bump(tracks, e.trackId, () => ({ name: e.title, plays: 0, ms: 0, artist: e.artists[0] ?? 'Unknown artist', id: e.trackId }), e);
    if (e.album) bump(albums, `${e.album}\u0000${e.artists[0] ?? ''}`, () => ({ name: e.album!, plays: 0, ms: 0, artist: e.artists[0] ?? 'Unknown artist' }), e);
    if (e.genres?.length) { genrePlays++; for (const g of new Set(e.genres.map((x) => x.toLowerCase()))) bump(genres, g, () => ({ name: g, plays: 0, ms: 0 }), e); }
    const d = new Date(e.t); hours[d.getHours()]! += e.ms; weekdays[d.getDay()]! += e.ms; byDay.set(dayKey(e.t), (byDay.get(dayKey(e.t)) ?? 0) + e.ms);
  }
  const min = RULES.minPlaysForRankings;
  return {
    plays: plays.length, skips: inRange.length - plays.length, ms: plays.reduce((n, e) => n + e.ms, 0), distinctTracks: new Set(plays.map((e) => e.trackId)).size,
    firstAt: events.length ? Math.min(...events.map((e) => e.t)) : null, enough: plays.length >= min, playsNeeded: Math.max(0, min - plays.length),
    artists: top(artists, topN), tracks: top(tracks, topN), albums: top(albums, topN), hours, weekdays,
    days: [...byDay].sort((a, b) => a[0].localeCompare(b[0])).map(([day, ms]) => ({ day, ms })), genres: top(genres, 8), genrePlays,
  };
}

export interface Bucket { label: string; from: number; to: number; plays: number; ms: number; topArtist?: string }
/** The last `count` calendar weeks (Monday start) or months, newest last. Empty buckets are real zeros, not hidden. */
export function buckets(events: ListenEvent[], unit: 'week' | 'month', now: number, count: number): Bucket[] {
  const out: Bucket[] = [], d = new Date(now);
  d.setHours(0, 0, 0, 0);
  if (unit === 'week') d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); else d.setDate(1);
  for (let i = 0; i < count; i++) {
    const from = new Date(d), to = new Date(d);
    if (unit === 'week') { from.setDate(d.getDate() - 7 * (count - 1 - i)); to.setTime(from.getTime()); to.setDate(from.getDate() + 7); }
    else { from.setMonth(d.getMonth() - (count - 1 - i)); to.setTime(from.getTime()); to.setMonth(from.getMonth() + 1); }
    const s = summarize(events, from.getTime(), to.getTime(), 1);
    out.push({ label: unit === 'week' ? `Week of ${from.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}` : from.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }), from: from.getTime(), to: to.getTime(), plays: s.plays, ms: s.ms, topArtist: s.plays >= 3 ? s.artists[0]?.name : undefined });
  }
  return out;
}

export function toCsv(events: ListenEvent[]): string {
  const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  return ['started_at,track,artists,album,genres,provider,listened_seconds,track_seconds,kind,finished', ...events.map((e) => [new Date(e.t).toISOString(), q(e.title), q(e.artists.join('; ')), q(e.album), q(e.genres?.join('; ')), e.provider, Math.round(e.ms / 1000), Math.round(e.dur / 1000), e.kind, e.done].join(','))].join('\n') + '\n';
}

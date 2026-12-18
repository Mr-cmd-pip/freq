import type { Playback, Track } from './types';

const DURATION_TOLERANCE_MS = 3000;
const RANK: Record<Playback['kind'], number> = { full: 3, spotify: 2, none: 0 };

/** Words that make a recording a *different* recording. Remaster/mono/stereo/deluxe are the same performance and do not appear here. */
const VERSION_WORDS: Array<[string, RegExp]> = [
  ['live', /\b(live|en vivo|unplugged|in concert|session)\b/], ['remix', /\b(remix|rmx|rework|bootleg|vip|flip|mashup|dub mix|club mix|extended mix)\b/],
  ['acoustic', /\bacoustic\b/], ['instrumental', /\binstrumental\b/], ['karaoke', /\b(karaoke|backing track)\b/], ['demo', /\b(demo|rough mix|alternate|alt take|outtake)\b/],
  ['cover', /\b(cover|tribute|originally performed|made famous)\b/], ['edit', /\b(radio edit|single edit|edit)\b/], ['sped', /\b(sped up|slowed|reverb|nightcore|8d)\b/],
  ['orchestral', /\b(orchestral|piano version|string version|lofi version|lo-fi version)\b/],
];

/** The distinguishing tags in a title ("Song (Live at X)" -> 'live'). A remix by "DJ X" is 'remix' whatever the DJ's name. */
export function versionTags(title: string): string[] {
  const t = title.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return VERSION_WORDS.filter(([, re]) => re.test(t)).map(([k]) => k).sort();
}

/** Lowercase, strip accents, "(feat. x)", remaster/mono/stereo/deluxe suffixes and punctuation. Version words (live, remix, ...) are kept so different recordings stay different. */
export function normalize(s: string): string {
  return s
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[([](feat|ft|with)\.?[^)\]]*[)\]]/g, '')
    .replace(/\s-\s(feat|ft)\.?\s.*$/g, '')
    .replace(/\s-\s(\d{4}\s)?(digital\s)?(remaster(ed)?|mono|stereo)( version)?(\s\d{4})?$/g, '')
    .replace(/[([](\d{4}\s)?(digital\s)?(remaster(ed)?|mono|stereo|deluxe|bonus track|explicit|clean)( version| edition)?(\s\d{4})?[)\]]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const sameTags = (a: string, b: string) => versionTags(a).join() === versionTags(b).join();
const creditNames = (t: Track) => t.artists.map((x) => normalize(x.name)).filter(Boolean);

/**
 * Same recording?  Matching ISRCs are decisive. Otherwise ALL of: same normalized title, same version tags (an original never merges with a
 * live/remix/cover/instrumental/...), same primary artist, and durations within 3 s. Two different ISRCs are never merged (re-releases stay separate).
 */
export function sameRecording(a: Track, b: Track): boolean {
  if (a.isrc && b.isrc) return a.isrc.toUpperCase() === b.isrc.toUpperCase();
  if (normalize(a.title) !== normalize(b.title) || !sameTags(a.title, b.title)) return false;
  const [x, y] = [creditNames(a)[0], creditNames(b)[0]];
  if (!x || x !== y) return false;
  return Math.abs(a.durationMs - b.durationMs) <= DURATION_TOLERANCE_MS;
}

/** What a user can do with a result, in words the UI shows. `metadata` = we know it exists but cannot play it here. */
export function availability(t: Track): 'full' | 'spotify' | 'metadata' {
  return t.playback.kind === 'full' ? 'full' : t.playback.kind === 'spotify' ? 'spotify' : 'metadata';
}

/**
 * Merge duplicates: ISRC first, then normalized title + primary artist + duration (±3s).
 * The best-playable copy becomes primary; the rest are kept in `alternates`. Input order is preserved
 * by first appearance. O(n²) — fine for search pages (<~200 tracks).
 */
export function dedupeTracks(tracks: Track[]): Track[] {
  const groups: Track[][] = [];
  for (const t of tracks) {
    const g = groups.find((grp) => grp.some((m) => sameRecording(m, t)));
    if (g) g.push(t); else groups.push([t]);
  }
  return groups.map((g) => {
    const sorted = [...g].sort((a, b) => RANK[b.playback.kind] - RANK[a.playback.kind]);
    const [primary, ...rest] = sorted as [Track, ...Track[]];
    const isrc = primary.isrc ?? g.find((t) => t.isrc)?.isrc;
    const artworkUrl = primary.artworkUrl ?? g.find((t) => t.artworkUrl)?.artworkUrl;
    return { ...primary, isrc, artworkUrl, alternates: rest.length ? rest : undefined };
  });
}

/**
 * The copy of a merged track that can actually be heard right now. Dedupe ranks full streams, then Spotify, but a Spotify copy is
 * useless without a linked Premium account, so fall back to the first alternate `reasonOf` accepts. Returns null if none work.
 */
export function usableCopy(t: Track, reasonOf: (t: Track) => string | null): Track | null {
  if (!reasonOf(t)) return t;
  const alt = (t.alternates ?? []).find((a) => !reasonOf(a));
  return alt ? { ...alt, alternates: [{ ...t, alternates: undefined }, ...(t.alternates ?? []).filter((a) => a !== alt)] } : null;
}

import type { Playback, Track } from './types';

const DURATION_TOLERANCE_MS = 3000;
const RANK: Record<Playback['kind'], number> = { full: 3, spotify: 2, preview: 1, none: 0 };

/** Lowercase, strip accents, "(feat. x)", "- remastered 2011" style suffixes and punctuation. */
export function normalize(s: string): string {
  return s
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[([](feat|ft|with)\.?[^)\]]*[)\]]/g, '')
    .replace(/\s-\s.*(remaster|version|mix|edit|live).*$/g, '')
    .replace(/[([][^)\]]*(remaster|version|mono|stereo|deluxe)[^)\]]*[)\]]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function sameRecording(a: Track, b: Track): boolean {
  if (a.isrc && b.isrc) return a.isrc.toUpperCase() === b.isrc.toUpperCase();
  if (normalize(a.title) !== normalize(b.title)) return false;
  if (normalize(a.artists[0]?.name ?? '') !== normalize(b.artists[0]?.name ?? '')) return false;
  return Math.abs(a.durationMs - b.durationMs) <= DURATION_TOLERANCE_MS;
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
 * The copy of a merged track that can actually be heard right now. Dedupe ranks Spotify above previews, but a Spotify copy is
 * useless without a linked Premium account, so fall back to the first alternate `reasonOf` accepts. Returns null if none work.
 */
export function usableCopy(t: Track, reasonOf: (t: Track) => string | null): Track | null {
  if (!reasonOf(t)) return t;
  const alt = (t.alternates ?? []).find((a) => !reasonOf(a));
  return alt ? { ...alt, alternates: [{ ...t, alternates: undefined }, ...(t.alternates ?? []).filter((a) => a !== alt)] } : null;
}

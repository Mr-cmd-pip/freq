import type { ProviderId, Track } from './types';

/**
 * One place that says what each provider's terms let Freq do. Every consumer (catalog cache, lyrics, queue, artwork effects, UI) asks here,
 * and the tests iterate over this table. Sources: PROVIDER_REPORT.md (read 2026-12-18). Changing a value here is a compliance decision.
 */
export interface ProviderPolicy {
  /** May third-party lyrics be shown with this provider's playback? (Spotify policy III.5: no.) */
  lyrics: boolean;
  /** May artwork be tinted, blurred, overlaid, scaled in a morph, or have colours extracted for effects? (Spotify design rules: no.) */
  artEffects: boolean;
  /** Tracks of different classes are never queued together (nor crossfaded). */
  queueClass: 'spotify' | 'other';
  /** Metadata cache lifetime and how long a saved copy may stand in for a failing provider. `null` = never stored. */
  cache: { ttlMs: number; staleMs: number } | null;
}

const MIN = 60_000;
const OPEN: ProviderPolicy = { lyrics: true, artEffects: true, queueClass: 'other', cache: { ttlMs: 30 * MIN, staleMs: 30 * MIN } };

export const PROVIDER_POLICY: Record<ProviderId, ProviderPolicy> = {
  jamendo: { ...OPEN, cache: { ttlMs: 30 * MIN, staleMs: 30 * MIN } },   // provisional: terms allow caching only "reasonably necessary"
  spotify: { lyrics: false, artEffects: false, queueClass: 'spotify', cache: null },
  audius: { ...OPEN, cache: null },                                       // API Terms: session-only caching
  mock: OPEN, demo: { ...OPEN, cache: null }, local: { ...OPEN, cache: null }, musicbrainz: OPEN,
};

/** An id with no entry (a test fixture, a provider added later without a policy) is treated as an ordinary source that is never cached: nothing is stored, nothing crashes. */
const UNKNOWN: ProviderPolicy = { ...OPEN, cache: null };
export const providerPolicy = (p: ProviderId | string): ProviderPolicy => PROVIDER_POLICY[p as ProviderId] ?? UNKNOWN;
export const queueClass = (p: ProviderId | string) => providerPolicy(p).queueClass;

/** Keep only the tracks in the same queue class as `tracks[start]`; returns the new start index and how many were left out. */
export function sameClass(tracks: Track[], start: number) {
  const pick = tracks[start] ?? tracks[0];
  if (!pick) return { items: [] as Track[], start: 0, dropped: 0 };
  const cls = queueClass(pick.provider), items = tracks.filter((t) => queueClass(t.provider) === cls);
  return { items, start: Math.max(0, items.indexOf(pick)), dropped: tracks.length - items.length };
}

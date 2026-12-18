import type { Album, Track } from '@freq/shared';
import { eq } from 'drizzle-orm';
import type { Db } from './db';
import type { SpotifyProvider } from './providers/spotify';
import { history, likes, playlistItems, savedAlbums } from './schema';

/**
 * Spotify content is never stored beyond its id (Spotify Developer Terms IV.3.1: no persistent copies of Spotify Content).
 * A saved Spotify row is `{id, provider}` only; titles, artists, artwork and durations are fetched fresh from Spotify when the list is read,
 * and never cached. If Spotify can't answer (signed out, outage, removed track) the row is kept and shown as "Spotify track, unavailable"
 * with a link, so a user's library never loses entries.
 */
const MAX_BATCHES = 8;   // Workers Free allows 50 subrequests per request; hydration never uses more than this

export const isSpotifyRow = (o: unknown): o is { id: string; provider: 'spotify' } => !!o && typeof o === 'object' && (o as { provider?: string }).provider === 'spotify';

/** What gets written for a Spotify track/album: identifiers only. */
export function stubFor(o: { id: string; attribution?: { url?: string } }, kind: 'track' | 'album') {
  return { id: o.id, provider: 'spotify', stub: kind };
}

const sid = (id: string) => id.split(':').pop()!;
const unavailable = (id: string, kind: 'track' | 'album'): Track | Omit<Album, 'tracks'> => {
  const url = `https://open.spotify.com/${kind}/${sid(id)}`, attribution = { provider: 'spotify' as const, label: 'Spotify', url };
  return kind === 'track'
    ? { id, provider: 'spotify', title: 'Spotify track, unavailable', durationMs: 0, artists: [{ name: 'Open on Spotify' }], playback: { kind: 'none', reason: 'Spotify details could not be loaded right now.' }, attribution }
    : { id, provider: 'spotify', title: 'Spotify album, unavailable', artists: [{ name: 'Open on Spotify' }], attribution };
};

/** Replace every Spotify entry in `items` with fresh metadata (or a placeholder). Non-Spotify entries pass through untouched. */
export async function hydrate<T>(items: T[], kind: 'track' | 'album', sp: SpotifyProvider | null): Promise<T[]> {
  const ids = [...new Set((items as unknown[]).filter(isSpotifyRow).map((i) => i.id))], fresh = new Map<string, unknown>(), size = kind === 'track' ? 50 : 20;
  for (let b = 0; sp && b < MAX_BATCHES && b * size < ids.length; b++) {
    const chunk = ids.slice(b * size, (b + 1) * size).map(sid);
    try { for (const x of kind === 'track' ? await sp.tracksByIds(chunk) : await sp.albumsByIds(chunk)) fresh.set((x as { id: string }).id, x); } catch { /* placeholders below */ }
  }
  return items.map((i) => (isSpotifyRow(i) ? ((fresh.get((i as { id: string }).id) ?? unavailable((i as { id: string }).id, kind)) as T) : i));
}

/**
 * Rewrites rows saved before Phase 3 (which hold full Spotify metadata) down to ids. Idempotent. NOT run automatically: it is an irreversible
 * change to stored user data, so it ships as a function plus a test and waits for the owner's approval to run against production.
 */
export async function scrubSpotifyRows(db: Db): Promise<number> {
  let n = 0;
  const tables = [[likes, 'track'], [history, 'track'], [playlistItems, 'track'], [savedAlbums, 'album']] as const;
  for (const [t, kind] of tables) {
    for (const r of await db.select().from(t).all() as Array<{ id?: number; userId?: number; trackId?: string; albumId?: string; json: string }>) {
      let o: { id?: string; provider?: string; stub?: string }; try { o = JSON.parse(r.json); } catch { continue; }
      if (o.provider !== 'spotify' || o.stub) continue;
      const json = JSON.stringify(stubFor(o as { id: string }, kind));
      await db.update(t as typeof likes).set({ json } as never).where(eq((t as typeof likes).json, r.json)).run();
      n++;
    }
  }
  return n;
}

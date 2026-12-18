import { parseLyrics, parseLRC, plainToStatic, providerPolicy, type Lyrics, type ProviderId } from '@freq/shared';
import type { Cache } from '../db';
import type { LrclibClient, LyricsQuery, MusixmatchClient, RawLyrics } from './clients';
import { mockLyrics } from './mock';

const DAY = 86_400_000;
const providerOf = (id: string) => id.slice(0, id.indexOf(':')) as ProviderId;
/** `restricted`: lyrics are deliberately not provided for this track (provider policy); no lyrics source is contacted. */
export interface LyricsResult { lyrics: Lyrics | null; instrumental?: boolean; restricted?: string }

export const SPOTIFY_LYRICS_NOTE = 'Lyrics are not shown with Spotify tracks: Spotify’s developer policy does not allow combining its content with lyrics from another service.';

/**
 * Lookup chain: mock (demo tracks) -> DB cache -> LRCLIB (exact, then search) -> Musixmatch (if keyed) -> plain-text fallback.
 * Lyrics are cached per track purely to serve playback (7 days; misses 1 day) and always carry their source.
 */
export class LyricsService {
  constructor(private cache: Cache, private lrclib: LrclibClient, private musixmatch?: MusixmatchClient) {}

  async get(q: LyricsQuery): Promise<LyricsResult> {
    if (!providerPolicy(providerOf(q.id)).lyrics) return { lyrics: null, restricted: SPOTIFY_LYRICS_NOTE };   // before the cache and every upstream
    const demo = mockLyrics(q.id);
    if (demo) return { lyrics: parseLyrics(demo.text, { durationSec: q.durationMs / 1000, source: 'Freq demo lyrics' }) };
    if (q.id.startsWith('mock:')) return { lyrics: null };
    return this.cache.wrap<LyricsResult>(`lyrics:${q.id}`, (v) => (v.lyrics || v.instrumental ? 7 * DAY : DAY), () => this.fetch(q));
  }

  private async fetch(q: LyricsQuery): Promise<LyricsResult> {
    const durationSec = q.durationMs / 1000;
    let raw: RawLyrics | null = await this.lrclib.lookup(q);
    if (raw?.instrumental) return { lyrics: null, instrumental: true };
    if (!raw?.synced && !raw?.plain && this.musixmatch) raw = (await this.musixmatch.lookup(q)) ?? raw;
    if (raw?.synced) {
      const parsed = parseLRC(raw.synced, { durationSec, source: raw.source });
      if (parsed.lines.length) return { lyrics: parsed };
    }
    return { lyrics: raw?.plain ? plainToStatic(raw.plain, raw.source) : null };
  }
}

import { parseLyrics, parseLRC, plainToStatic, type Lyrics } from '@freq/shared';
import type { Cache } from '../db';
import type { LrclibClient, LyricsQuery, MusixmatchClient, RawLyrics } from './clients';
import { mockLyrics } from './mock';

const DAY = 86_400_000;
export interface LyricsResult { lyrics: Lyrics | null; instrumental?: boolean }

/**
 * Lookup chain: mock (demo tracks) -> DB cache -> LRCLIB (exact, then search) -> Musixmatch (if keyed) -> plain-text fallback.
 * Lyrics are cached per track purely to serve playback (7 days; misses 1 day) and always carry their source.
 */
export class LyricsService {
  constructor(private cache: Cache, private lrclib: LrclibClient, private musixmatch?: MusixmatchClient) {}

  async get(q: LyricsQuery): Promise<LyricsResult> {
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

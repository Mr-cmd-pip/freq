import { Http, HttpError } from '../http';

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface RawLyrics { synced?: string; plain?: string; instrumental?: boolean; source: string }
export interface LyricsQuery { id: string; title: string; artist: string; album?: string; durationMs: number }

/** LRCLIB: free, no key. Asks for a descriptive User-Agent. */
export class LrclibClient {
  constructor(private http = new Http({ userAgent: 'Freq/0.1 (lyrics lookup)' })) {}

  private raw(r: any): RawLyrics { return { synced: r.syncedLyrics || undefined, plain: r.plainLyrics || undefined, instrumental: !!r.instrumental, source: 'LRCLIB' }; }

  async lookup(q: LyricsQuery): Promise<RawLyrics | null> {
    const dur = Math.round(q.durationMs / 1000);
    if (q.album) {
      try {
        const p = new URLSearchParams({ track_name: q.title, artist_name: q.artist, album_name: q.album, duration: String(dur) });
        return this.raw(await this.http.json(`https://lrclib.net/api/get?${p}`));
      } catch (e) { if (!(e instanceof HttpError && e.status === 404)) throw e; }
    }
    const p = new URLSearchParams({ track_name: q.title, artist_name: q.artist });
    const hits = await this.http.json<any[]>(`https://lrclib.net/api/search?${p}`);
    const near = hits.filter((h) => Math.abs((h.duration ?? 0) - dur) <= 3);
    const pick = near.find((h) => h.syncedLyrics) ?? near.find((h) => h.plainLyrics || h.instrumental) ?? null;
    return pick ? this.raw(pick) : null;
  }
}

/** Optional Musixmatch fallback (plain text only on the free tier). Enabled by MUSIXMATCH_API_KEY. */
export class MusixmatchClient {
  constructor(private key: string, private http = new Http({ userAgent: 'Freq/0.1' })) {}
  async lookup(q: LyricsQuery): Promise<RawLyrics | null> {
    const p = new URLSearchParams({ q_track: q.title, q_artist: q.artist, apikey: this.key });
    const r = await this.http.json<any>(`https://api.musixmatch.com/ws/1.1/matcher.lyrics.get?${p}`);
    const status = r.message?.header?.status_code;
    if (status === 404) return null;
    if (status !== 200) throw new HttpError(status ?? 502, `Musixmatch status ${status}`);
    const body: string | undefined = r.message?.body?.lyrics?.lyrics_body;
    // the free tier appends a "*******" disclaimer after a truncated body
    const plain = body?.split('\n*******')[0]?.trim();
    return plain ? { plain, source: 'Musixmatch' } : null;
  }
}

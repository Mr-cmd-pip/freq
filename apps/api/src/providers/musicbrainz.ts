import { Http } from '../http';

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface Enrichment { mbid?: string; releaseMbid?: string; artworkUrl?: string }

/**
 * Enrichment only (not a playback source): ISRC -> recording MBID -> Cover Art Archive front cover.
 * MusicBrainz asks for ≤1 req/s and a User-Agent with contact info — set MB_CONTACT in .env.
 */
export class MusicBrainz {
  constructor(contact: string, private http = new Http({ userAgent: `Freq/0.1 ( ${contact} )`, minIntervalMs: 1100, concurrency: 1, maxRetries: 2, baseDelayMs: 1500 })) {}

  async byIsrc(isrc: string): Promise<Enrichment> {
    const r = await this.http.json<any>(`https://musicbrainz.org/ws/2/recording?query=${encodeURIComponent(`isrc:${isrc}`)}&fmt=json&limit=1`);
    const rec = r.recordings?.[0];
    if (!rec) return {};
    const releaseMbid: string | undefined = rec.releases?.[0]?.id;
    // CAA serves the image via redirect; we only need a stable URL, so no extra request.
    return { mbid: rec.id, releaseMbid, artworkUrl: releaseMbid ? `https://coverartarchive.org/release/${releaseMbid}/front-500` : undefined };
  }
}

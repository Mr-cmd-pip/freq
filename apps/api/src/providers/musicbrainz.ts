import { normalize, versionTags } from '@freq/shared';
import { Http, HttpError, type FetchFn } from '../http';

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface Enrichment { mbid?: string; releaseMbid?: string; releaseGroupMbid?: string; releaseDate?: string; isrcs?: string[] }

const MBID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ISRC = /^[A-Z]{2}[A-Z0-9]{3}\d{7}$/;
export const isMbid = (s: unknown): s is string => typeof s === 'string' && MBID.test(s);
export const isIsrc = (s: unknown): s is string => typeof s === 'string' && ISRC.test(s.toUpperCase().replace(/-/g, ''));
export const cleanIsrc = (s: string) => s.toUpperCase().replace(/-/g, '');

/** Cover Art Archive outcomes, kept apart so "no art" is never mistaken for "service down" (and only the former is cached). */
export type CoverResult =
  | { status: 'found'; url: string }
  | { status: 'missing' }       // 404: no such release, or no front image chosen
  | { status: 'invalid' }       // 400 or a malformed id: never even sent
  | { status: 'rate_limited'; retryAfterMs?: number }
  | { status: 'outage'; detail: string };

/**
 * Enrichment only (not a playback source). Documented rules (musicbrainz.org/doc/MusicBrainz_API/Rate_Limiting, checked 2026-12-18):
 * at most one request per second per client, and a User-Agent that includes contact info; throttled requests get HTTP 503.
 * All requests go through one lane (spaced 1.1 s apart, one at a time). Core data is CC0; tags/genres/ratings are CC BY-NC-SA
 * (non-commercial, credit MusicBrainz), so we only use ids, titles, dates and credits here.
 */
export class MusicBrainz {
  constructor(contact: string, private http = new Http({ userAgent: `Freq/0.1 ( ${contact} )`, minIntervalMs: 1100, concurrency: 1, maxRetries: 1, baseDelayMs: 1500, maxRetryAfterMs: 3000 }), private fetchFn: FetchFn = (u, i) => fetch(u, i)) {}

  /**
   * ISRC -> recordings. An ISRC can map to several recordings, and a recording may have no release linked yet (seen live for Get Lucky's
   * radio edit); then only `mbid` comes back and the caller falls back to `matchRecording`. (`release-groups` is not a valid inc here: it 400s.)
   */
  async byIsrc(raw: string): Promise<Enrichment> {
    if (!isIsrc(raw)) throw new HttpError(400, `Not a valid ISRC: ${raw}`);
    const isrc = cleanIsrc(raw);
    let r: any;
    try { r = await this.http.json<any>(`https://musicbrainz.org/ws/2/isrc/${isrc}?inc=releases+artist-credits&fmt=json`); }
    catch (e) { if (e instanceof HttpError && e.status === 404) return {}; throw e; }
    const rec = (r.recordings as any[] | undefined)?.find((x) => x.releases?.length) ?? r.recordings?.[0];
    return rec ? this.pick(rec) : {};
  }

  /**
   * Find the recording for title+artist. Strict on purpose: a candidate must score >= 95, have the same normalized title and the same
   * version tags (so a live recording never matches the studio one), and, when both durations are known, be within 3 s.
   */
  async matchRecording(q: { title: string; artist: string; durationMs?: number }): Promise<Enrichment> {
    const esc = (s: string) => s.replace(/(["\\])/g, '\\$1');
    const query = `recording:"${esc(q.title)}" AND artist:"${esc(q.artist)}"`;
    const r = await this.http.json<any>(`https://musicbrainz.org/ws/2/recording?query=${encodeURIComponent(query)}&fmt=json&limit=5`);
    const want = normalize(q.title), tags = versionTags(q.title).join();
    const hit = (r.recordings as any[] | undefined)?.find((c) =>
      (c.score ?? 0) >= 95 && normalize(c.title ?? '') === want && versionTags(c.title ?? '').join() === tags &&
      normalize(c['artist-credit']?.[0]?.name ?? '') === normalize(q.artist) &&
      (!q.durationMs || !c.length || Math.abs(c.length - q.durationMs) <= 3000));
    return hit ? this.pick(hit) : {};
  }

  private pick(rec: any): Enrichment {
    const rel = (rec.releases as any[] | undefined)?.find((x) => x.status === 'Official') ?? rec.releases?.[0];
    return {
      mbid: isMbid(rec.id) ? rec.id : undefined, releaseMbid: isMbid(rel?.id) ? rel.id : undefined,
      releaseGroupMbid: isMbid(rel?.['release-group']?.id) ? rel['release-group'].id : undefined,
      // the recording's first release date is the original's; a release's own date may be a later compilation or reissue
      releaseDate: rec['first-release-date'] || rel?.date || undefined,
    };
  }

  /** Front cover for a release (falling back to its release group). Verifies the image exists instead of guessing a URL. */
  async cover(releaseMbid?: string, releaseGroupMbid?: string): Promise<CoverResult> {
    const ids: Array<['release' | 'release-group', string]> = [];
    if (releaseMbid) ids.push(['release', releaseMbid]);
    if (releaseGroupMbid) ids.push(['release-group', releaseGroupMbid]);
    if (!ids.length || ids.some(([, id]) => !isMbid(id))) return { status: 'invalid' };
    let last: CoverResult = { status: 'missing' };
    for (const [kind, id] of ids) {
      const url = `https://coverartarchive.org/${kind}/${id}/front-500`;
      let res: Response;
      try { res = await this.fetchFn(url, { method: 'HEAD', redirect: 'manual', headers: { 'User-Agent': 'Freq/0.1' } }); }
      catch (e) { return { status: 'outage', detail: (e as Error).message }; }
      if (res.status === 200 || (res.status >= 300 && res.status < 400)) return { status: 'found', url };
      if (res.status === 404) { last = { status: 'missing' }; continue; }
      if (res.status === 400) return { status: 'invalid' };
      if (res.status === 429 || res.status === 503) { const ra = Number(res.headers.get('retry-after')); return { status: 'rate_limited', retryAfterMs: ra > 0 ? ra * 1000 : undefined }; }
      return { status: 'outage', detail: `HTTP ${res.status}` };
    }
    return last;
  }
}

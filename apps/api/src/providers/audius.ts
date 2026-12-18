import type { Attribution, Track } from '@freq/shared';
import { BaseProvider } from './base';
import { Http } from '../http';

/* eslint-disable @typescript-eslint/no-explicit-any */
const HOST = 'https://api.audius.co/v1';
const APP = 'Freq';

/**
 * Independent artists' own uploads, streamed from Audius. OFF unless AUDIUS_ENABLED=true (see PROVIDER_REPORT.md: using the API
 * means accepting Audius's API Terms, which only the owner can do). Per those terms (read 2026-12-18) cached content must not outlive the
 * session, so the catalog treats this provider as uncached. Stream URLs are Audius's own redirecting endpoint, never copied or stored.
 */
export class AudiusProvider extends BaseProvider {
  readonly id = 'audius' as const;
  readonly attribution: Attribution = { provider: 'audius', label: 'Audius', url: 'https://audius.co', license: 'Set by each artist' };
  constructor(private http = new Http({ userAgent: 'Freq/0.1', concurrency: 3 })) { super(); }

  private track(t: any): Track {
    const gated = t.is_stream_gated || t.access?.stream === false || !t.is_streamable || t.is_delete || t.is_available === false;
    return {
      id: `audius:${t.id}`, provider: 'audius', title: t.title, durationMs: (t.duration ?? 0) * 1000,
      artists: [{ id: `audius:artist:${t.user?.id ?? ''}`, name: t.user?.name ?? 'Unknown artist' }],
      isrc: t.isrc || undefined, releaseDate: t.release_date ? String(t.release_date).slice(0, 10) : undefined,
      artworkUrl: t.artwork?.['480x480'] || t.artwork?.['150x150'] || undefined,
      playback: gated ? { kind: 'none', reason: 'The artist limits streaming of this track on Audius' } : { kind: 'full', url: `${HOST}/tracks/${t.id}/stream?app_name=${APP}` },
      attribution: { ...this.attribution, url: t.permalink ? `https://audius.co${t.permalink}` : this.attribution.url, license: t.license || this.attribution.license },
    };
  }

  async searchTracks(q: string, limit = 20, signal?: AbortSignal): Promise<Track[]> {
    const r = await this.http.json<any>(`${HOST}/tracks/search?query=${encodeURIComponent(q)}&limit=${limit}&app_name=${APP}`, { signal });
    return ((r.data ?? []) as any[]).filter((t) => t?.id && t.title && !t.is_unlisted).map((t) => this.track(t));
  }
  async getTrack(id: string): Promise<Track | null> {
    const r = await this.http.json<any>(`${HOST}/tracks/${encodeURIComponent(id)}?app_name=${APP}`).catch((e) => { if (e?.status === 404) return null; throw e; });
    return r?.data?.id ? this.track(r.data) : null;
  }
}

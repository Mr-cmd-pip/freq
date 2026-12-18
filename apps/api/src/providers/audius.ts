import type { Attribution, Playlist, Track } from '@freq/shared';
import { BaseProvider } from './base';
import { Http } from '../http';

/* eslint-disable @typescript-eslint/no-explicit-any */
const BASE = 'https://api.audius.co/v1';
const APP = 'freq';

/** Full-length independent tracks via the public Audius API. */
export class AudiusProvider extends BaseProvider {
  readonly id = 'audius' as const;
  readonly attribution: Attribution = { provider: 'audius', label: 'Audius', url: 'https://audius.co' };
  constructor(private http = new Http()) { super(); }

  private track(t: any): Track {
    return {
      id: `audius:${t.id}`, provider: 'audius', title: t.title, durationMs: (t.duration ?? 0) * 1000, // seconds
      artists: [{ id: `audius:user:${t.user?.id}`, name: t.user?.name ?? 'Unknown' }],
      isrc: t.isrc || undefined,
      artworkUrl: t.artwork?.['480x480'] ?? t.artwork?.['150x150'],
      playback: t.is_streamable === false ? { kind: 'none', reason: 'Artist disabled streaming on Audius' } : { kind: 'full', url: `${BASE}/tracks/${t.id}/stream?app_name=${APP}` },
      attribution: { ...this.attribution, license: t.license || undefined, url: t.permalink ? `https://audius.co${t.permalink}` : this.attribution.url },
    };
  }
  async searchTracks(q: string, limit = 25) { return (await this.http.json<any>(`${BASE}/tracks/search?query=${encodeURIComponent(q)}&limit=${limit}&app_name=${APP}`)).data.map((t: any) => this.track(t)) as Track[]; }
  async getTrack(id: string) { const r = await this.http.json<any>(`${BASE}/tracks/${id}?app_name=${APP}`); return r.data ? this.track(r.data) : null; }
  async getPlaylist(id: string): Promise<Playlist | null> {
    const r = await this.http.json<any>(`${BASE}/playlists/${id}?app_name=${APP}`); const p = r.data?.[0];
    return p ? { id: `audius:${p.id}`, provider: 'audius', title: p.playlist_name, description: p.description || undefined, artworkUrl: p.artwork?.['480x480'],
      tracks: (p.tracks ?? []).map((t: any) => this.track(t)), attribution: this.attribution } : null;
  }
}

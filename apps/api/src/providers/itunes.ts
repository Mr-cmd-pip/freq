import type { Album, Artist, Attribution, Track } from '@freq/shared';
import { BaseProvider } from './base';
import { Http } from '../http';

/* eslint-disable @typescript-eslint/no-explicit-any */
const BASE = 'https://itunes.apple.com';
const art = (u?: string) => u?.replace(/\/\d+x\d+bb\.(jpg|png)$/, '/600x600bb.$1');

export class ITunesProvider extends BaseProvider {
  readonly id = 'itunes' as const;
  readonly attribution: Attribution = { provider: 'itunes', label: 'Apple Music / iTunes', url: 'https://www.apple.com/itunes/' };
  constructor(private http = new Http()) { super(); }

  private track(t: any): Track {
    return {
      id: `itunes:${t.trackId}`, provider: 'itunes', title: t.trackName, durationMs: t.trackTimeMillis ?? 0, // already ms
      artists: [{ id: t.artistId ? `itunes:${t.artistId}` : undefined, name: t.artistName }],
      album: t.collectionId ? { id: `itunes:${t.collectionId}`, title: t.collectionName } : undefined,
      artworkUrl: art(t.artworkUrl100), explicit: t.trackExplicitness === 'explicit' || undefined,
      playback: t.previewUrl ? { kind: 'preview', url: t.previewUrl } : { kind: 'none', reason: 'No iTunes preview for this track' },
      attribution: this.attribution,
    };
  }
  private collection(c: any): Omit<Album, 'tracks'> {
    return { id: `itunes:${c.collectionId}`, provider: 'itunes', title: c.collectionName, artists: [{ id: `itunes:${c.artistId}`, name: c.artistName }],
      artworkUrl: art(c.artworkUrl100), releaseDate: c.releaseDate?.slice(0, 10), attribution: this.attribution };
  }
  private async lookup(qs: string): Promise<any[]> { return (await this.http.json<any>(`${BASE}/lookup?${qs}`)).results ?? []; }

  async searchTracks(q: string, limit = 25) {
    const r = await this.http.json<any>(`${BASE}/search?term=${encodeURIComponent(q)}&entity=song&limit=${limit}`);
    return (r.results as any[]).filter((x) => x.kind === 'song').map((x) => this.track(x));
  }
  async getTrack(id: string) { const [t] = await this.lookup(`id=${id}`); return t ? this.track(t) : null; }
  async getAlbum(id: string): Promise<Album | null> {
    const [c, ...songs] = await this.lookup(`id=${id}&entity=song`);
    return c ? { ...this.collection(c), tracks: songs.filter((s) => s.kind === 'song').map((s) => this.track(s)) } : null;
  }
  async getArtist(id: string): Promise<Artist | null> {
    const [a, ...rest] = await this.lookup(`id=${id}&entity=album&limit=20`);
    if (!a) return null;
    const songs = await this.lookup(`id=${id}&entity=song&limit=10`);
    return { id: `itunes:${a.artistId}`, provider: 'itunes', name: a.artistName, topTracks: songs.filter((s) => s.kind === 'song').map((s) => this.track(s)),
      albums: rest.filter((c) => c.collectionType === 'Album').map((c) => this.collection(c)), attribution: this.attribution };
  }
}

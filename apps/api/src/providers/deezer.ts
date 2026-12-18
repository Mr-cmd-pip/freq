import type { Album, AlbumShelf, Artist, Attribution, Playlist, Track } from '@freq/shared';
import { BaseProvider } from './base';
import { Http, HttpError } from '../http';

/* eslint-disable @typescript-eslint/no-explicit-any */
const BASE = 'https://api.deezer.com';

export class DeezerProvider extends BaseProvider {
  readonly id = 'deezer' as const;
  readonly attribution: Attribution = { provider: 'deezer', label: 'Deezer', url: 'https://www.deezer.com' };
  constructor(private http = new Http()) { super(); }

  /** Deezer answers errors with HTTP 200 + {error:{code,message}}; quota is code 4. */
  private async get<T = any>(path: string): Promise<T> {
    const body = await this.http.json<any>(BASE + path);
    if (body?.error) throw new HttpError(body.error.code === 4 ? 429 : body.error.code === 800 ? 404 : 502, `Deezer: ${body.error.message ?? 'error'}`);
    return body;
  }

  private track(t: any, album?: { id: number; title: string; cover?: string }): Track {
    const a = t.album ?? album;
    return {
      id: `deezer:${t.id}`, provider: 'deezer', title: t.title, durationMs: (t.duration ?? 0) * 1000, // Deezer reports seconds
      artists: [{ id: t.artist?.id ? `deezer:${t.artist.id}` : undefined, name: t.artist?.name ?? 'Unknown' }],
      album: a ? { id: `deezer:${a.id}`, title: a.title } : undefined,
      isrc: t.isrc || undefined, explicit: t.explicit_lyrics || undefined,
      artworkUrl: a?.cover_big ?? a?.cover ?? undefined,
      playback: t.preview ? { kind: 'preview', url: t.preview } : { kind: 'none', reason: 'Deezer provides no preview for this track' },
      attribution: this.attribution,
    };
  }
  private albumRef(a: any): Omit<Album, 'tracks'> {
    return { id: `deezer:${a.id}`, provider: 'deezer', title: a.title, artists: [{ id: a.artist?.id ? `deezer:${a.artist.id}` : undefined, name: a.artist?.name ?? 'Unknown' }],
      artworkUrl: a.cover_big ?? a.cover_medium, releaseDate: a.release_date, attribution: this.attribution };
  }

  async searchTracks(q: string, limit = 25) { return (await this.get(`/search?q=${encodeURIComponent(q)}&limit=${limit}`)).data.map((t: any) => this.track(t)) as Track[]; }
  async getTrack(id: string) { return this.track(await this.get(`/track/${id}`)); }

  async getAlbum(id: string): Promise<Album> {
    const a = await this.get(`/album/${id}`);
    return { ...this.albumRef(a), tracks: (a.tracks?.data ?? []).map((t: any) => this.track({ ...t, album: a })) };
  }
  async getArtist(id: string): Promise<Artist> {
    const [a, top, albums] = await Promise.all([this.get(`/artist/${id}`), this.get(`/artist/${id}/top?limit=10`), this.get(`/artist/${id}/albums?limit=20`)]);
    return { id: `deezer:${a.id}`, provider: 'deezer', name: a.name, imageUrl: a.picture_big, topTracks: top.data.map((t: any) => this.track(t)),
      albums: albums.data.map((x: any) => this.albumRef({ ...x, artist: a })), attribution: this.attribution };
  }
  async getPlaylist(id: string): Promise<Playlist> {
    const p = await this.get(`/playlist/${id}`);
    return { id: `deezer:${p.id}`, provider: 'deezer', title: p.title, description: p.description || undefined, artworkUrl: p.picture_big,
      tracks: (p.tracks?.data ?? []).map((t: any) => this.track(t)), attribution: this.attribution };
  }

  /**
   * /editorial/0/releases currently returns {"data":[],"total":0}. We still try it first so the real
   * feed is used if Deezer restores it, then fall back to the albums chart — labelled as a chart, not "new".
   */
  async getNewReleases(): Promise<AlbumShelf> {
    const rel = await this.get('/editorial/0/releases?limit=20');
    if (rel.data?.length) return { title: 'New releases', albums: rel.data.map((a: any) => this.albumRef(a)) };
    const chart = await this.get('/chart/0/albums?limit=20');
    return { title: 'Trending albums', note: 'Deezer’s new-releases feed is empty right now, so this is Deezer’s albums chart (what people are playing), not new releases.',
      albums: chart.data.map((a: any) => this.albumRef(a)) };
  }
  async getChartTracks(): Promise<Track[]> { return (await this.get('/chart/0/tracks?limit=20')).data.map((t: any) => this.track(t)); }
}

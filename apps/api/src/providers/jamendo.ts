import type { Album, AlbumShelf, Artist, ArtistCard, ArtistShelf, Attribution, Track, TrackShelf } from '@freq/shared';
import { BaseProvider } from './base';
import { Http } from '../http';

/* eslint-disable @typescript-eslint/no-explicit-any */
const BASE = 'https://api.jamendo.com/v3.0';

/** "https://creativecommons.org/licenses/by-nc-sa/3.0/" -> "CC BY-NC-SA 3.0" */
export function ccName(url?: string): string | undefined {
  const m = url?.match(/licenses\/([a-z-]+)\/([\d.]+)/i);
  return m ? `CC ${m[1]!.toUpperCase()} ${m[2]}` : url ? 'Creative Commons' : undefined;
}

/** Full-length Creative Commons tracks. Needs a free client_id (JAMENDO_CLIENT_ID). */
export class JamendoProvider extends BaseProvider {
  readonly id = 'jamendo' as const;
  readonly attribution: Attribution = { provider: 'jamendo', label: 'Jamendo', url: 'https://www.jamendo.com', license: 'Creative Commons (per track)' };
  constructor(private clientId: string, private http = new Http()) { super(); }

  private url(path: string, qs: Record<string, string | number> = {}) {
    const p = new URLSearchParams({ client_id: this.clientId, format: 'json', ...Object.fromEntries(Object.entries(qs).map(([k, v]) => [k, String(v)])) });
    return `${BASE}/${path}/?${p}`;
  }
  private async list(path: string, qs: Record<string, string | number>, signal?: AbortSignal) {
    const r = await this.http.json<any>(this.url(path, qs), { signal });
    if (r.headers?.status === 'failed') throw new Error(`Jamendo: ${r.headers.error_message ?? 'request failed'}`);
    return r.results as any[];
  }
  private track(t: any): Track {
    const license = ccName(t.license_ccurl);
    return {
      id: `jamendo:${t.id}`, provider: 'jamendo', title: t.name, durationMs: (t.duration ?? 0) * 1000, // seconds
      artists: [{ id: `jamendo:artist:${t.artist_id}`, name: t.artist_name }],
      album: t.album_id ? { id: `jamendo:${t.album_id}`, title: t.album_name } : undefined,
      artworkUrl: t.image || t.album_image || undefined,
      genres: Array.isArray(t.musicinfo?.tags?.genres) && t.musicinfo.tags.genres.length ? t.musicinfo.tags.genres.slice(0, 3).map(String) : undefined,
      playback: t.audio ? { kind: 'full', url: t.audio } : { kind: 'none', reason: 'Jamendo has no stream for this track' },
      attribution: { ...this.attribution, license, licenseUrl: t.license_ccurl, url: t.shareurl ?? this.attribution.url },
    };
  }

  async searchTracks(q: string, limit = 25, signal?: AbortSignal) { return (await this.list('tracks', { search: q, limit, audioformat: 'mp32', include: 'licenses+musicinfo' }, signal)).map((t) => this.track(t)); }
  async getTrack(id: string) { const [t] = await this.list('tracks', { id, audioformat: 'mp32', include: 'licenses+musicinfo' }); return t ? this.track(t) : null; }
  async getAlbum(id: string): Promise<Album | null> {
    const [a] = await this.list('albums/tracks', { id, audioformat: 'mp32' });
    if (!a) return null;
    const tracks = (a.tracks as any[]).map((t) => this.track({ ...t, album_id: a.id, album_name: a.name, artist_id: a.artist_id, artist_name: a.artist_name, image: a.image, license_ccurl: t.license_ccurl }));
    return { id: `jamendo:${a.id}`, provider: 'jamendo', title: a.name, artists: [{ id: `jamendo:artist:${a.artist_id}`, name: a.artist_name }], artworkUrl: a.image, releaseDate: a.releasedate, tracks, attribution: this.attribution };
  }
  async getArtist(id: string): Promise<Artist | null> {
    const aid = id.replace(/^artist:/, '');
    const [[withTracks], [withAlbums]] = await Promise.all([
      this.list('artists/tracks', { id: aid, audioformat: 'mp32', order: 'popularity_total', limit: 1 }),
      this.list('artists/albums', { id: aid, limit: 1 }),
    ]);
    const a = withTracks ?? withAlbums;
    if (!a) return null;
    const artist = [{ id: `jamendo:artist:${a.id}`, name: a.name }];
    return {
      id: `jamendo:artist:${a.id}`, provider: 'jamendo', name: a.name, imageUrl: a.image || undefined, attribution: this.attribution,
      topTracks: ((withTracks?.tracks ?? []) as any[]).slice(0, 10).map((t) => this.track({ ...t, artist_id: a.id, artist_name: a.name })),
      albums: ((withAlbums?.albums ?? []) as any[]).map((x) => ({ id: `jamendo:${x.id}`, provider: 'jamendo' as const, title: x.name, artists: artist, artworkUrl: x.image, releaseDate: x.releasedate, attribution: this.attribution })),
    };
  }
  private albumRef(a: any): Omit<Album, 'tracks'> {
    return { id: `jamendo:${a.id}`, provider: 'jamendo', title: a.name, artists: [{ id: `jamendo:artist:${a.artist_id}`, name: a.artist_name }], artworkUrl: a.image || undefined, releaseDate: a.releasedate, attribution: this.attribution };
  }
  private artistCard(a: any): ArtistCard {
    return { id: `jamendo:artist:${a.id}`, provider: 'jamendo', name: a.name, imageUrl: a.image || undefined, attribution: { ...this.attribution, url: a.shareurl ?? this.attribution.url } };
  }
  async searchAlbums(q: string, limit = 12, signal?: AbortSignal) { return (await this.list('albums', { namesearch: q, limit }, signal)).map((a) => this.albumRef(a)); }
  async searchArtists(q: string, limit = 12, signal?: AbortSignal) { return (await this.list('artists', { namesearch: q, limit }, signal)).map((a) => this.artistCard(a)); }
  /** Jamendo's own weekly popularity ranking: not our statistic, and labelled as Jamendo's. */
  async getPopularTracks(): Promise<TrackShelf> {
    const tracks = await this.list('tracks', { order: 'popularity_week', limit: 10, audioformat: 'mp32', include: 'licenses+musicinfo' });
    return { title: 'Popular this week', note: 'Ranked by Jamendo listeners.', tracks: tracks.map((t) => this.track(t)) };
  }
  async getFeaturedArtists(): Promise<ArtistShelf> {
    const artists = await this.list('artists', { order: 'popularity_week', limit: 14 });
    return { title: 'Independent artists', note: 'Popular on Jamendo this week.', artists: artists.map((a) => this.artistCard(a)) };
  }
  /** Genuinely new: ordered by release date. */
  async getNewReleases(): Promise<AlbumShelf> {
    const albums = await this.list('albums', { order: 'releasedate_desc', limit: 20 });
    return { title: 'New on Jamendo', note: 'Free, full-length Creative Commons releases.',
      albums: albums.map((a) => ({ id: `jamendo:${a.id}`, provider: 'jamendo' as const, title: a.name, artists: [{ id: `jamendo:artist:${a.artist_id}`, name: a.artist_name }], artworkUrl: a.image, releaseDate: a.releasedate, attribution: this.attribution })) };
  }
}

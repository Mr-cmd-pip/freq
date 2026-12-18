import type { ArtistCard, Album, Artist, Attribution, Playlist, Track } from '@freq/shared';
import { BaseProvider } from './base';
import { Http, HttpError } from '../http';

/* eslint-disable @typescript-eslint/no-explicit-any */
const BASE = 'https://api.spotify.com/v1';
export const FORBIDDEN_MSG = 'Spotify refused this request (403). Likely causes: your Spotify account isn’t on this app’s allowlist (a Personal-tier app allows only its owner plus up to 5 added users), the app owner doesn’t have Premium, a permission is missing (reconnect Spotify), or — for playback — your account isn’t Premium.';
const QUOTA_MSG = 'Spotify’s request quota for this app is used up, so Spotify features are paused for now. Try again later.';
/** Quota exhaustion: stop calling Spotify (per isolate) instead of retrying into it. */
let quotaUntil = 0;
const strip = (id: string, kind: string) => id.replace(new RegExp(`^${kind}:`), '');

/**
 * Metadata + the user's library through the Spotify Web API, using that user's token.
 * Written for the Development-Mode / Personal tier: search limit ≤ 10, no top-tracks / recommendations /
 * audio-features endpoints, and no reliance on preview_url (it isn't there). Audio is played by the Web Playback SDK
 * (Premium only), so every playable track carries `{kind:'spotify', uri}`.
 */
/** Test hook. */
export const resetQuota = () => { quotaUntil = 0; };
export class SpotifyProvider extends BaseProvider {
  readonly id = 'spotify' as const;
  readonly attribution: Attribution = { provider: 'spotify', label: 'Spotify', url: 'https://open.spotify.com' };
  constructor(private token: () => Promise<string>, private http = new Http({ userAgent: 'Freq/0.1' })) { super(); }

  private async get<T = any>(path: string, signal?: AbortSignal): Promise<T> {
    if (Date.now() < quotaUntil) throw new HttpError(429, QUOTA_MSG);
    try { return await this.http.json<T>(BASE + path, { headers: { Authorization: `Bearer ${await this.token()}` }, signal }); }
    catch (e) {
      if (!(e instanceof HttpError)) throw e;
      if (e.reason === 'QUOTA_EXCEEDED') { quotaUntil = Date.now() + 15 * 60_000; throw new HttpError(429, QUOTA_MSG); }
      if (e.status === 403) throw new HttpError(403, FORBIDDEN_MSG);
      if (e.status === 401) throw new HttpError(401, 'Your Spotify session expired. Reconnect Spotify.');
      throw e;
    }
  }

  track(t: any, album?: any): Track {
    const a = t.album ?? album;
    const blocked = t.is_playable === false || t.restrictions;
    const why = t.restrictions?.reason === 'product' ? 'Not available for your Spotify subscription' : t.restrictions?.reason === 'explicit' ? 'Blocked by your explicit-content setting' : 'Not playable in your market';
    return {
      id: `spotify:${t.id}`, provider: 'spotify', title: t.name, durationMs: t.duration_ms ?? 0, // already ms
      artists: (t.artists ?? []).map((x: any) => ({ id: x.id ? `spotify:artist:${x.id}` : undefined, name: x.name })),
      album: a?.id ? { id: `spotify:album:${a.id}`, title: a.name } : undefined,
      isrc: t.external_ids?.isrc || undefined, // deprecated field: often absent, so dedupe falls back to title+artist+duration
      explicit: t.explicit || undefined, artworkUrl: a?.images?.[0]?.url,
      playback: blocked ? { kind: 'none', reason: why } : { kind: 'spotify', uri: t.uri ?? `spotify:track:${t.id}` },
      attribution: { ...this.attribution, url: t.external_urls?.spotify ?? this.attribution.url },
    };
  }
  private albumRef(a: any): Omit<Album, 'tracks'> {
    return { id: `spotify:album:${a.id}`, provider: 'spotify', title: a.name, artists: (a.artists ?? []).map((x: any) => ({ id: x.id ? `spotify:artist:${x.id}` : undefined, name: x.name })),
      artworkUrl: a.images?.[0]?.url, releaseDate: a.release_date, attribution: { ...this.attribution, url: a.external_urls?.spotify ?? this.attribution.url } };
  }

  async searchTracks(q: string, limit = 10, signal?: AbortSignal) {
    const r = await this.get(`/search?q=${encodeURIComponent(q)}&type=track&limit=${Math.min(limit, 10)}`, signal); // API max for search is 10
    return (r.tracks?.items ?? []).filter(Boolean).map((t: any) => this.track(t)) as Track[];
  }
  async searchAlbums(q: string, limit = 10, signal?: AbortSignal) {
    const r = await this.get(`/search?q=${encodeURIComponent(q)}&type=album&limit=${Math.min(limit, 10)}`, signal);
    return (r.albums?.items ?? []).filter(Boolean).map((a: any) => this.albumRef(a)) as Array<Omit<Album, 'tracks'>>;
  }
  async searchArtists(q: string, limit = 10, signal?: AbortSignal) {
    const r = await this.get(`/search?q=${encodeURIComponent(q)}&type=artist&limit=${Math.min(limit, 10)}`, signal);
    return (r.artists?.items ?? []).filter(Boolean).map((a: any) => ({ id: `spotify:artist:${a.id}`, provider: 'spotify' as const, name: a.name, imageUrl: a.images?.[0]?.url, attribution: { ...this.attribution, url: a.external_urls?.spotify ?? this.attribution.url } })) as ArtistCard[];
  }
  /** Fresh metadata for up to 50 track ids in ONE call (Spotify's batch limit); ids that no longer resolve are simply absent. */
  async tracksByIds(ids: string[]): Promise<Track[]> {
    if (!ids.length) return [];
    const r = await this.get(`/tracks?ids=${ids.slice(0, 50).map(encodeURIComponent).join(',')}`);
    return (r.tracks ?? []).filter(Boolean).map((t: any) => this.track(t)) as Track[];
  }
  /** Same for albums (Spotify's batch limit is 20). */
  async albumsByIds(ids: string[]): Promise<Array<Omit<Album, 'tracks'>>> {
    if (!ids.length) return [];
    const r = await this.get(`/albums?ids=${ids.slice(0, 20).map(encodeURIComponent).join(',')}`);
    return (r.albums ?? []).filter(Boolean).map((a: any) => this.albumRef(a));
  }
  async getTrack(id: string) { return this.track(await this.get(`/tracks/${id}`)); }

  async getAlbum(id: string): Promise<Album> {
    const a = await this.get(`/albums/${strip(id, 'album')}`);
    // note: only the first page of tracks (≤50) — enough for nearly all albums
    return { ...this.albumRef(a), tracks: (a.tracks?.items ?? []).map((t: any) => this.track(t, a)) };
  }
  async getArtist(id: string): Promise<Artist> {
    const aid = strip(id, 'artist');
    const a = await this.get(`/artists/${aid}`);
    // No top-tracks endpoint in this API tier: "popular" is a search for the artist's tracks.
    const [songs, albums] = await Promise.all([this.get(`/search?q=${encodeURIComponent(`artist:"${a.name}"`)}&type=track&limit=10`), this.get(`/artists/${aid}/albums?include_groups=album,single&limit=10`)]);
    return { id: `spotify:artist:${a.id}`, provider: 'spotify', name: a.name, imageUrl: a.images?.[0]?.url,
      topTracks: (songs.tracks?.items ?? []).map((t: any) => this.track(t)), albums: (albums.items ?? []).map((x: any) => this.albumRef(x)), attribution: this.attribution };
  }
  async getPlaylist(id: string): Promise<Playlist> {
    const pid = strip(id, 'playlist');
    try {
      const [meta, page] = await Promise.all([this.get(`/playlists/${pid}?fields=id,name,description,images`), this.get(`/playlists/${pid}/items?limit=100`)]);
      return { id: `spotify:playlist:${meta.id}`, provider: 'spotify', title: meta.name, description: meta.description || undefined, artworkUrl: meta.images?.[0]?.url, tracks: this.playlistTracks(page), attribution: this.attribution };
    } catch (e) {
      if (e instanceof HttpError && e.status === 404) throw new HttpError(404, 'Spotify playlist not found — Spotify-owned editorial playlists aren’t available through the API.');
      throw e;
    }
  }
  /** `item` is the current field, `track` the deprecated one; episodes, local files and nulls are skipped. */
  private playlistTracks(page: any): Track[] {
    return (page.items ?? []).map((i: any) => i?.item ?? i?.track).filter((t: any) => t && t.type === 'track' && !t.is_local && t.id).map((t: any) => this.track(t));
  }

  // ── the signed-in user's own library ──
  async savedTracks(): Promise<Track[]> { return ((await this.get('/me/tracks?limit=50')).items ?? []).map((i: any) => this.track(i.track)); }
  async savedAlbums(): Promise<Omit<Album, 'tracks'>[]> { return ((await this.get('/me/albums?limit=50')).items ?? []).map((i: any) => this.albumRef(i.album)); }
  async myPlaylists(): Promise<Array<Pick<Playlist, 'id' | 'title' | 'artworkUrl'> & { trackCount?: number }>> {
    return ((await this.get('/me/playlists?limit=50')).items ?? []).filter(Boolean).map((p: any) => ({ id: `spotify:playlist:${p.id}`, title: p.name, artworkUrl: p.images?.[0]?.url, trackCount: (p.items ?? p.tracks)?.total }));
  }
}

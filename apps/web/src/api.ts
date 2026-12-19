import { guest } from './guest/store';
import { getToken } from './token';
import type { Lyrics, Album, AlbumShelf, Artist, ArtistCard, ArtistShelf, Playlist, ProviderError, Result, Track, TrackShelf, Attribution } from '@freq/shared';

const BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? '';
/** Server-relative assets (demo audio/art) need the API origin when the web app is hosted elsewhere. */
export const asset = (u?: string) => (u && u.startsWith('/api/') ? BASE + u : u);

export class ApiError extends Error { constructor(public status: number, message: string) { super(message); } }

export interface User { id: number; displayName: string; spotifyLinked: boolean }
export interface PlaylistSummary { id: number; name: string; trackCount: number; updatedAt: number }
export interface UserPlaylist { id: number; name: string; items: Array<{ itemId: number; track: Track }> }
export interface SpotifyLibrary { tracks: Track[]; albums: Array<Omit<Album, 'tracks'>>; playlists: Array<{ id: string; title: string; artworkUrl?: string; trackCount?: number }>; errors: ProviderError[] }

async function req<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const token = getToken();
  const res = await fetch(BASE + path, { method, signal, headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined })
    .catch((e: Error) => { if (e.name === 'AbortError') throw e; throw new ApiError(0, 'Can’t reach the server. Check your connection and try again.'); });
  if (!res.ok) {
    const msg = ((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? `Request failed (${res.status})`;
    throw new ApiError(res.status, res.status === 429 && res.headers.get('retry-after') ? `${msg} (retry in ${res.headers.get('retry-after')}s)` : msg);
  }
  return res.json() as Promise<T>;
}
const get = <T>(path: string, signal?: AbortSignal) => req<T>('GET', path, undefined, signal);
const enc = encodeURIComponent;

export const api = {
  search: (q: string, o: { providers?: string[]; playable?: boolean } = {}, signal?: AbortSignal) =>
    get<Result<Track[]>>(`/api/search?q=${encodeURIComponent(q)}${o.providers?.length ? `&providers=${o.providers.join(',')}` : ''}${o.playable ? '&playable=1' : ''}`, signal),
  track: (id: string, fresh = false) => get<Track>(`/api/tracks/${encodeURIComponent(id)}${fresh ? '?fresh=1' : ''}`),
  album: (id: string) => get<Album>(`/api/albums/${encodeURIComponent(id)}`),
  artist: (id: string) => get<Artist>(`/api/artists/${encodeURIComponent(id)}`),
  playlist: (id: string) => get<Playlist>(`/api/playlists/${encodeURIComponent(id)}`),
  home: () => get<{ shelves: AlbumShelf[]; popular?: TrackShelf; artists?: ArtistShelf; errors: ProviderError[] }>('/api/home'),
  searchKind: <K extends 'album' | 'artist'>(q: string, kind: K, signal?: AbortSignal) =>
    get<Result<K extends 'album' ? Array<Omit<Album, 'tracks'>> : ArtistCard[]>>(`/api/search?q=${encodeURIComponent(q)}&type=${kind}`, signal),
  lyrics: (t: Track) => get<{ lyrics: Lyrics | null; instrumental?: boolean; restricted?: string; reportUrl: string }>(
    `/api/lyrics?${new URLSearchParams({ id: t.id, title: t.title, artist: t.artists[0]?.name ?? '', album: t.album?.title ?? '', durationMs: String(t.durationMs) })}`),
  providers: () => get<{ offlineDemo: boolean; providers: Attribution[] }>('/api/providers'),

  // account + library
  config: () => get<{ spotify: { clientId: string; redirectUri: string; content?: boolean } | null; demo: boolean }>('/api/config'),
  me: () => get<{ user: User }>('/api/me'),
  /** Offline-demo servers only: a throwaway account so the app can be tried without Spotify. */
  demoLogin: (name: string) => req<{ token: string; user: User }>('POST', '/api/auth/demo', { name }),
  logout: () => req<unknown>('POST', '/api/auth/logout', {}),
  exportAccount: () => get<unknown>('/api/me/export'),
  deleteAccount: () => req<unknown>('DELETE', '/api/me'),
  likes: () => get<{ items: Track[] }>('/api/me/likes'),
  like: (track: Track) => req<unknown>('PUT', '/api/me/likes', { track }),
  unlike: (id: string) => req<unknown>('DELETE', `/api/me/likes/${enc(id)}`),
  savedAlbums: () => get<{ items: Array<Omit<Album, 'tracks'>> }>('/api/me/albums'),
  saveAlbum: (album: Omit<Album, 'tracks'>) => req<unknown>('PUT', '/api/me/albums', { album }),
  unsaveAlbum: (id: string) => req<unknown>('DELETE', `/api/me/albums/${enc(id)}`),
  history: () => get<{ items: Track[] }>('/api/me/history'),
  addHistory: (track: Track) => req<unknown>('POST', '/api/me/history', { track }),
  playlists: () => get<{ items: PlaylistSummary[] }>('/api/me/playlists'),
  createPlaylist: (name: string) => req<PlaylistSummary>('POST', '/api/me/playlists', { name }),
  userPlaylist: (id: number) => get<UserPlaylist>(`/api/me/playlists/${id}`),
  renamePlaylist: (id: number, name: string) => req<unknown>('PATCH', `/api/me/playlists/${id}`, { name }),
  deletePlaylist: (id: number) => req<unknown>('DELETE', `/api/me/playlists/${id}`),
  addToPlaylist: (id: number, track: Track) => req<{ itemId: number }>('POST', `/api/me/playlists/${id}/tracks`, { track }),
  reorderPlaylist: (id: number, itemIds: number[]) => req<unknown>('PUT', `/api/me/playlists/${id}/order`, { itemIds }),
  removeFromPlaylist: (id: number, itemId: number) => req<unknown>('DELETE', `/api/me/playlists/${id}/tracks/${itemId}`),
  // spotify
  spotifyLogin: (code: string, codeVerifier: string, redirectUri: string) => req<{ token: string; user: User }>('POST', '/api/auth/spotify', { code, codeVerifier, redirectUri }),
  spotifyToken: () => get<{ accessToken: string }>('/api/spotify/token'),
  spotifyLibrary: () => get<SpotifyLibrary>('/api/spotify/library'),
  spotifyPlay: (deviceId: string, uri: string, positionMs: number) => req<unknown>('POST', '/api/spotify/play', { deviceId, uri, positionMs }),
};

/** Library calls go to the account (server) when signed in, and to this device (guest store) when not. */
const mine = ['likes', 'like', 'unlike', 'savedAlbums', 'saveAlbum', 'unsaveAlbum', 'history', 'addHistory', 'playlists', 'createPlaylist', 'userPlaylist', 'renamePlaylist', 'deletePlaylist', 'addToPlaylist', 'reorderPlaylist', 'removeFromPlaylist'] as const;
export const serverApi = { ...api } as typeof api;
for (const k of mine) (api as Record<string, unknown>)[k] = (...a: unknown[]) => ((getToken() ? serverApi : guest) as unknown as Record<string, (...x: unknown[]) => unknown>)[k]!(...a);

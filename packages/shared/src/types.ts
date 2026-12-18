export type ProviderId = 'mock' | 'deezer' | 'itunes' | 'jamendo' | 'audius' | 'spotify' | 'musicbrainz';

/** How (and whether) a track can be heard. `preview` = ~30s clip; `full` = licensed full stream. */
export type Playback =
  | { kind: 'full'; url: string }
  | { kind: 'preview'; url: string }
  | { kind: 'spotify'; uri: string }
  | { kind: 'none'; reason: string };

export interface Attribution {
  provider: ProviderId;
  /** Human label, e.g. "Deezer". */
  label: string;
  url?: string;
  /** e.g. "CC BY-NC-SA 3.0" for Jamendo */
  license?: string;
  licenseUrl?: string;
}

export interface ArtistRef { id?: string; name: string }
export interface AlbumRef { id?: string; title: string }

export interface Track {
  /** `${provider}:${providerId}` */
  id: string;
  provider: ProviderId;
  title: string;
  artists: ArtistRef[];
  album?: AlbumRef;
  /** Always milliseconds (Deezer reports seconds, iTunes ms — providers normalize). */
  durationMs: number;
  isrc?: string;
  artworkUrl?: string;
  explicit?: boolean;
  playback: Playback;
  attribution: Attribution;
  /** Same recording from other providers, filled in by dedupe. */
  alternates?: Track[];
}

export interface Album {
  id: string; provider: ProviderId; title: string; artists: ArtistRef[]; artworkUrl?: string;
  releaseDate?: string; tracks: Track[]; attribution: Attribution;
}
export interface Artist {
  id: string; provider: ProviderId; name: string; imageUrl?: string;
  topTracks: Track[]; albums: Omit<Album, 'tracks'>[]; attribution: Attribution;
}
export interface Playlist {
  id: string; provider: ProviderId; title: string; description?: string; artworkUrl?: string;
  tracks: Track[]; attribution: Attribution;
}

/** A shelf of albums on Home. `label` must say honestly what the list is. */
export interface AlbumShelf { title: string; note?: string; albums: Omit<Album, 'tracks'>[] }

export interface ProviderError { provider: ProviderId; status?: number; message: string }
export interface Result<T> { items: T; errors: ProviderError[] }

export interface CatalogProvider {
  readonly id: ProviderId;
  readonly attribution: Attribution;
  searchTracks(q: string, limit?: number): Promise<Track[]>;
  getTrack(providerId: string): Promise<Track | null>;
  getAlbum(providerId: string): Promise<Album | null>;
  getArtist(providerId: string): Promise<Artist | null>;
  getNewReleases(): Promise<AlbumShelf | null>;
  getPlaylist(providerId: string): Promise<Playlist | null>;
}

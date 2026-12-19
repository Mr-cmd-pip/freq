export type ProviderId = 'mock' | 'demo' | 'local' | 'jamendo' | 'spotify' | 'musicbrainz' | 'audius';

/** How (and whether) a track can be heard. `full` = licensed full stream; `spotify` = played by the Web Playback SDK. */
export type Playback =
  | { kind: 'full'; url: string }
  | { kind: 'spotify'; uri: string }
  | { kind: 'none'; reason: string };

export interface Attribution {
  provider: ProviderId;
  /** Human label, e.g. "Jamendo". */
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
  /** Always milliseconds (providers normalize). */
  durationMs: number;
  isrc?: string;
  /** MusicBrainz recording id, when we matched one with confidence. */
  mbid?: string;
  releaseDate?: string;
  artworkUrl?: string;
  /** Who supplied the artwork when it did not come with the track (e.g. 'Cover Art Archive'). */
  artworkSource?: string;
  explicit?: boolean;
  /** Genre tags when the provider supplies them (Jamendo does); never guessed. */
  genres?: string[];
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
/** An artist as shown on a card (no tracks loaded). */
export type ArtistCard = Pick<Artist, 'id' | 'provider' | 'name' | 'imageUrl' | 'attribution'>;
export interface TrackShelf { title: string; note?: string; tracks: Track[] }
export interface ArtistShelf { title: string; note?: string; artists: ArtistCard[] }
export type EntityKind = 'track' | 'album' | 'artist';

/** `stale`: the provider is failing and these are saved results. `code` is a stable machine-readable reason. */
export interface ProviderError { provider: ProviderId; status?: number; message: string; code?: 'timeout' | 'rate_limited' | 'unavailable' | 'circuit_open' | 'refused' | 'error'; retryAfterMs?: number; stale?: boolean }
export interface ProviderStatus {
  provider: ProviderId; label: string;
  state: 'ok' | 'degraded' | 'down' | 'idle';
  /** What this provider can offer, so the UI never implies more. */
  playback: 'full' | 'spotify' | 'none';
  lastError?: string; lastOkAt?: number; lastLatencyMs?: number; retryAfterMs?: number;
}
export interface Result<T> { items: T; errors: ProviderError[]; providers?: ProviderStatus[] }

export interface CatalogProvider {
  readonly id: ProviderId;
  readonly attribution: Attribution;
  searchTracks(q: string, limit?: number, signal?: AbortSignal): Promise<Track[]>;
  getTrack(providerId: string): Promise<Track | null>;
  getAlbum(providerId: string): Promise<Album | null>;
  getArtist(providerId: string): Promise<Artist | null>;
  getNewReleases(): Promise<AlbumShelf | null>;
  getPlaylist(providerId: string): Promise<Playlist | null>;
  /** Optional: only providers whose upstream supports them implement these. */
  searchAlbums?(q: string, limit?: number, signal?: AbortSignal): Promise<Omit<Album, 'tracks'>[]>;
  searchArtists?(q: string, limit?: number, signal?: AbortSignal): Promise<ArtistCard[]>;
  getPopularTracks?(): Promise<TrackShelf | null>;
  getFeaturedArtists?(): Promise<ArtistShelf | null>;
}

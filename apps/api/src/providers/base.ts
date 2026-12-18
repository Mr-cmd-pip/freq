import type { Album, AlbumShelf, Artist, Attribution, CatalogProvider, Playlist, ProviderId, Track } from '@freq/shared';

/** Providers override only what their upstream supports; everything else answers "not available" (null). */
export abstract class BaseProvider implements CatalogProvider {
  abstract readonly id: ProviderId;
  abstract readonly attribution: Attribution;
  abstract searchTracks(q: string, limit?: number, signal?: AbortSignal): Promise<Track[]>;
  async getTrack(_id: string): Promise<Track | null> { return null; }
  async getAlbum(_id: string): Promise<Album | null> { return null; }
  async getArtist(_id: string): Promise<Artist | null> { return null; }
  async getNewReleases(): Promise<AlbumShelf | null> { return null; }
  async getPlaylist(_id: string): Promise<Playlist | null> { return null; }
}

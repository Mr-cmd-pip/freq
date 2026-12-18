import type { Album, AlbumShelf, Artist, ArtistCard, ArtistShelf, Attribution, Playlist, Track, TrackShelf } from '@freq/shared';
import { BaseProvider } from './base';

/** Original demo catalog + synthesized audio — the whole app runs offline with this. Lyrics for these live in lyrics/mock (Stage 2). */
export const MOCK_TRACKS = [
  { n: 1, title: 'Glass Hours', artist: 'Test Signal', album: 1, sec: 72, hue: 262 },
  { n: 2, title: 'Slow Voltage', artist: 'Test Signal', album: 1, sec: 66, hue: 285 },
  { n: 3, title: 'Night Bus Home', artist: 'Test Signal', album: 1, sec: 68, hue: 240 },
  { n: 4, title: 'Tidal Clock', artist: 'Paper Lanterns', album: 2, sec: 70, hue: 18 },
  { n: 5, title: 'Porch Light', artist: 'Paper Lanterns', album: 2, sec: 64, hue: 40 },
  { n: 6, title: 'Paper Moons', artist: 'Paper Lanterns', album: 2, sec: 75, hue: 340 },
];
const ALBUMS = [{ n: 1, title: 'Neon Orchard', artist: 'Test Signal', hue: 262 }, { n: 2, title: 'Small Hours', artist: 'Paper Lanterns', hue: 18 }];
const ARTISTS = ['Test Signal', 'Paper Lanterns'];

export function artSvg(hue: number): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300" viewBox="0 0 300 300"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue} 70% 55%)"/><stop offset="1" stop-color="hsl(${(hue + 60) % 360} 65% 25%)"/></linearGradient></defs><rect width="300" height="300" fill="url(#g)"/><circle cx="210" cy="90" r="46" fill="hsl(${(hue + 30) % 360} 80% 75% / .5)"/></svg>`;
}

export class MockProvider extends BaseProvider {
  readonly id = 'mock' as const;
  readonly attribution: Attribution = { provider: 'mock', label: 'Freq demo catalog', license: 'Original sample data (synthesized audio)' };

  private track(m: (typeof MOCK_TRACKS)[number]): Track {
    const al = ALBUMS[m.album - 1]!;
    return { id: `mock:${m.n}`, provider: 'mock', title: m.title, durationMs: m.sec * 1000, isrc: `FQ00000000${m.n}`,
      artists: [{ id: `mock:artist:${ARTISTS.indexOf(m.artist)}`, name: m.artist }], album: { id: `mock:album:${al.n}`, title: al.title },
      artworkUrl: `/api/mock/art/${m.hue}.svg`, playback: { kind: 'full', url: `/api/mock/audio/${m.n}.wav` }, attribution: this.attribution };
  }
  private albumRef(a: (typeof ALBUMS)[number]): Omit<Album, 'tracks'> {
    return { id: `mock:album:${a.n}`, provider: 'mock', title: a.title, artists: [{ id: `mock:artist:${ARTISTS.indexOf(a.artist)}`, name: a.artist }], artworkUrl: `/api/mock/art/${a.hue}.svg`, attribution: this.attribution };
  }
  async searchTracks(q: string) { const s = q.toLowerCase(); return MOCK_TRACKS.filter((m) => `${m.title} ${m.artist}`.toLowerCase().includes(s)).map((m) => this.track(m)); }
  async getTrack(id: string) { const m = MOCK_TRACKS.find((t) => String(t.n) === id); return m ? this.track(m) : null; }
  async getAlbum(id: string): Promise<Album | null> {
    const a = ALBUMS.find((x) => `album:${x.n}` === id); return a ? { ...this.albumRef(a), tracks: MOCK_TRACKS.filter((m) => m.album === a.n).map((m) => this.track(m)) } : null;
  }
  async getArtist(id: string): Promise<Artist | null> {
    const i = Number(id.replace('artist:', '')), name = ARTISTS[i]; if (!name) return null;
    return { id: `mock:artist:${i}`, provider: 'mock', name, topTracks: MOCK_TRACKS.filter((m) => m.artist === name).map((m) => this.track(m)),
      albums: ALBUMS.filter((a) => a.artist === name).map((a) => this.albumRef(a)), attribution: this.attribution };
  }
  async searchAlbums(q: string) { const s = q.toLowerCase(); return ALBUMS.filter((a) => `${a.title} ${a.artist}`.toLowerCase().includes(s)).map((a) => this.albumRef(a)); }
  async searchArtists(q: string): Promise<ArtistCard[]> {
    const s = q.toLowerCase();
    return ARTISTS.map((name, i) => ({ id: `mock:artist:${i}`, provider: 'mock' as const, name, attribution: this.attribution })).filter((a) => a.name.toLowerCase().includes(s));
  }
  async getPopularTracks(): Promise<TrackShelf> { return { title: 'Demo chart', note: 'Offline demo data.', tracks: MOCK_TRACKS.slice(0, 5).map((m) => this.track(m)) }; }
  async getFeaturedArtists(): Promise<ArtistShelf> { return { title: 'Demo artists', note: 'Offline demo data.', artists: ARTISTS.map((name, i) => ({ id: `mock:artist:${i}`, provider: 'mock' as const, name, attribution: this.attribution })) }; }
  async getNewReleases(): Promise<AlbumShelf> { return { title: 'Demo albums', note: 'Offline demo data.', albums: ALBUMS.map((a) => this.albumRef(a)) }; }
  async getPlaylist(id: string): Promise<Playlist | null> {
    return id === 'demo' ? { id: 'mock:demo', provider: 'mock', title: 'Demo mix', tracks: MOCK_TRACKS.map((m) => this.track(m)), attribution: this.attribution } : null;
  }
}

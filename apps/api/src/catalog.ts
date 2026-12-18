import { dedupeTracks, type Album, type AlbumShelf, type Artist, type ArtistCard, type ArtistShelf, type TrackShelf, type CatalogProvider, type Playlist, type ProviderError, type ProviderId, type Result, type Track } from '@freq/shared';
import type { Cache } from './db';
import { HttpError } from './http';
import type { MusicBrainz } from './providers/musicbrainz';

const MIN = 60_000;
const ttl = (_p: ProviderId) => 30 * MIN;

export class NotFound extends Error {}

const toError = (provider: ProviderId, e: unknown): ProviderError => ({
  provider, status: e instanceof HttpError ? e.status || undefined : undefined,
  message: e instanceof HttpError && e.status === 429 ? `${provider} is rate-limiting us — try again shortly` : e instanceof HttpError && e.status === 403 ? `${provider} refused the request (403)` : (e as Error).message,
});

export class Catalog {
  private byId: Map<ProviderId, CatalogProvider>;
  constructor(providers: CatalogProvider[], private cache: Cache, private mb?: MusicBrainz, private uncached: Set<ProviderId> = new Set()) {
    this.byId = new Map(providers.map((p) => [p.id, p]));
  }
  get providers() { return [...this.byId.values()]; }

  /** A view of this catalog with extra per-user providers (Spotify). Their results are never cached: they depend on whose token was used. */
  scoped(extra: CatalogProvider[]): Catalog { return new Catalog([...this.providers, ...extra], this.cache, this.mb, new Set(extra.map((p) => p.id))); }
  private memo<T>(pid: ProviderId, key: string, ttlMs: number | ((v: T) => number), fn: () => Promise<T>, fresh = false) {
    return this.uncached.has(pid) ? fn() : this.cache.wrap(key, ttlMs, fn, fresh);
  }

  /** One provider's failure never hides the others' results; failures are returned for the UI to show. */
  private async fanOut<T>(only: ProviderId[] | undefined, fn: (p: CatalogProvider) => Promise<T>): Promise<{ ok: T[]; errors: ProviderError[] }> {
    const ps = this.providers.filter((p) => !only?.length || only.includes(p.id));
    const settled = await Promise.allSettled(ps.map(fn));
    const ok: T[] = [], errors: ProviderError[] = [];
    settled.forEach((s, i) => (s.status === 'fulfilled' ? ok.push(s.value) : errors.push(toError(ps[i]!.id, s.reason))));
    return { ok, errors };
  }

  async search(q: string, opts: { providers?: ProviderId[]; playableOnly?: boolean } = {}): Promise<Result<Track[]>> {
    const { ok, errors } = await this.fanOut(opts.providers, (p) => this.memo(p.id, `search:${p.id}:${q.toLowerCase()}`, ttl(p.id), () => p.searchTracks(q)));
    let items = dedupeTracks(ok.flat());
    if (opts.playableOnly) items = items.filter((t) => t.playback.kind !== 'none');
    return { items, errors };
  }

  /** Album/artist search: only providers whose upstream supports it take part. */
  async searchKind(q: string, kind: 'album' | 'artist', opts: { providers?: ProviderId[] } = {}): Promise<Result<Array<Omit<Album, 'tracks'> | ArtistCard>>> {
    const { ok, errors } = await this.fanOut(opts.providers, async (p) => {
      const fn: ((q: string) => Promise<Array<Omit<Album, 'tracks'> | ArtistCard>>) | undefined = kind === 'album' ? p.searchAlbums?.bind(p) : p.searchArtists?.bind(p);
      return fn ? this.memo(p.id, `search:${kind}:${p.id}:${q.toLowerCase()}`, ttl(p.id), () => fn(q)) : [];
    });
    return { items: ok.flat(), errors };
  }

  private route(id: string): { p: CatalogProvider; pid: string } {
    const i = id.indexOf(':');
    const p = this.byId.get(id.slice(0, i) as ProviderId);
    if (!p && id.startsWith('spotify:')) throw new HttpError(401, 'Connect your Spotify account to view this.');
    if (i < 0 || !p) throw new NotFound(`Unknown provider in id "${id}"`);
    return { p, pid: id.slice(i + 1) };
  }
  private async one<T>(id: string, kind: string, pick: (p: CatalogProvider, pid: string) => Promise<T | null>, fresh = false): Promise<T> {
    const { p, pid } = this.route(id);
    const v = await this.memo(p.id, `${kind}:${id}`, ttl(p.id), async () => pick(p, pid), fresh);
    if (!v) throw new NotFound(`${kind} ${id} not found`);
    return v;
  }

  async track(id: string, fresh = false): Promise<Track> {
    const t = await this.one<Track>(id, 'track', (p, pid) => p.getTrack(pid), fresh);
    if (!t.artworkUrl && t.isrc && this.mb) {
      try { const e = await this.cache.wrap(`mb:${t.isrc}`, 24 * 60 * MIN, () => this.mb!.byIsrc(t.isrc!)); t.artworkUrl = e.artworkUrl; } catch { /* enrichment is best-effort */ }
    }
    return t;
  }
  album(id: string): Promise<Album> { return this.one<Album>(id, 'album', (p, pid) => p.getAlbum(pid)); }
  artist(id: string): Promise<Artist> { return this.one<Artist>(id, 'artist', (p, pid) => p.getArtist(pid)); }
  playlist(id: string): Promise<Playlist> { return this.one<Playlist>(id, 'playlist', (p, pid) => p.getPlaylist(pid)); }

  async home(): Promise<{ shelves: AlbumShelf[]; popular?: TrackShelf; artists?: ArtistShelf; errors: ProviderError[] }> {
    // The extra shelves are best-effort: a failure there never hides the albums or adds a second error banner.
    const [shelves, pop, feat] = await Promise.all([
      this.fanOut(undefined, async (p) => this.memo(p.id, `shelf:${p.id}`, ttl(p.id), () => p.getNewReleases())),
      this.fanOut(undefined, async (p) => (p.getPopularTracks ? this.memo(p.id, `popular:${p.id}`, ttl(p.id), () => p.getPopularTracks!()) : null)),
      this.fanOut(undefined, async (p) => (p.getFeaturedArtists ? this.memo(p.id, `featured:${p.id}`, ttl(p.id), () => p.getFeaturedArtists!()) : null)),
    ]);
    return { shelves: shelves.ok.filter((s): s is AlbumShelf => !!s), popular: pop.ok.find((s): s is TrackShelf => !!s), artists: feat.ok.find((s): s is ArtistShelf => !!s), errors: shelves.errors };
  }
}

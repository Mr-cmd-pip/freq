import { dedupeTracks, type Album, type AlbumShelf, type Artist, type CatalogProvider, type Playlist, type ProviderError, type ProviderId, type Result, type Track } from '@freq/shared';
import type { Cache } from './db';
import { HttpError } from './http';
import type { MusicBrainz } from './providers/musicbrainz';
import type { DeezerProvider } from './providers/deezer';

const MIN = 60_000;
/** Deezer preview URLs are signed and expire ~15 min after issue, so never cache them longer than 5. */
const ttl = (p: ProviderId) => (p === 'deezer' ? 5 * MIN : 30 * MIN);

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

  async home(): Promise<{ shelves: AlbumShelf[]; charts: Track[]; errors: ProviderError[] }> {
    const shelves = await this.fanOut(undefined, async (p) => this.memo(p.id, `shelf:${p.id}`, ttl(p.id), () => p.getNewReleases()));
    const deezer = this.byId.get('deezer') as DeezerProvider | undefined;
    const charts = deezer ? await this.fanOut(['deezer'], () => this.cache.wrap('charts:deezer', ttl('deezer'), () => deezer.getChartTracks())) : { ok: [], errors: [] };
    return { shelves: shelves.ok.filter((s): s is AlbumShelf => !!s), charts: charts.ok.flat(), errors: [...shelves.errors, ...charts.errors] };
  }
}

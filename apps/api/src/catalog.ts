import { dedupeTracks, providerPolicy, normalize, versionTags, type ProviderStatus, type Album, type AlbumShelf, type Artist, type ArtistCard, type ArtistShelf, type TrackShelf, type CatalogProvider, type Playlist, type ProviderError, type ProviderId, type Result, type Track } from '@freq/shared';
import type { Cache } from './db';
import { HttpError } from './http';
import type { MusicBrainz } from './providers/musicbrainz';
import { ProviderGuard, toProviderError } from './reliability';

const MIN = 60_000;

export type CacheOverrides = Partial<Record<ProviderId, { ttlMin?: number; staleMin?: number }>>;

export class NotFound extends Error {}

const HOUR = 60 * MIN;

export class Catalog {
  private byId: Map<ProviderId, CatalogProvider>;
  private uncached: Set<ProviderId>;
  /** `cacheOverrides` (minutes, from config) may only shorten or set durations for providers whose policy allows caching at all. */
  constructor(providers: CatalogProvider[], private cache: Cache, private mb?: MusicBrainz, uncached: Set<ProviderId> = new Set(), private guard = new ProviderGuard(), private cacheOverrides: CacheOverrides = {}) {
    this.byId = new Map(providers.map((p) => [p.id, p]));
    this.uncached = uncached;
  }
  /** Cache lifetimes for a provider: its policy, optionally overridden by config; `null` = this provider's content is never stored. */
  private pol(pid: ProviderId): { ttlMs: number; staleMs: number } | null {
    const base = providerPolicy(pid).cache;
    if (!base || this.uncached.has(pid)) return null;
    const o = this.cacheOverrides[pid];
    return { ttlMs: o?.ttlMin != null ? o.ttlMin * MIN : base.ttlMs, staleMs: o?.staleMin != null ? o.staleMin * MIN : base.staleMs };
  }
  private ttl = (pid: ProviderId) => this.pol(pid)?.ttlMs ?? 0;
  /** Health of every provider that took part, for the UI's status indicators. */
  status(): ProviderStatus[] { return this.providers.map((p) => this.guard.status(p.id, p.attribution.label, p.id === 'spotify' ? 'spotify' : p.id === 'mock' || p.id === 'jamendo' || p.id === 'audius' ? 'full' : 'none')); }
  get providers() { return [...this.byId.values()]; }

  /** A view of this catalog with extra per-user providers (Spotify). Their results are never cached: they depend on whose token was used. */
  scoped(extra: CatalogProvider[]): Catalog { return new Catalog([...this.providers, ...extra], this.cache, this.mb, new Set([...this.uncached, ...extra.map((p) => p.id)]), this.guard, this.cacheOverrides); }
  /** Cache (with stale recovery) around a guarded provider call. `stale` = the provider failed and a saved copy was served. */
  private async memoS<T>(pid: ProviderId, key: string, ttlMs: number | ((v: T) => number), fn: (signal: AbortSignal) => Promise<T>, signal?: AbortSignal): Promise<{ value: T; stale: boolean }> {
    const call = () => this.guard.run(pid, key, fn, { signal }), pol = this.pol(pid);
    return !pol ? { value: await call(), stale: false } : this.cache.wrapStale(key, typeof ttlMs === 'number' ? ttlMs : pol.ttlMs, call, pol.staleMs);
  }
  private async memo<T>(pid: ProviderId, key: string, ttlMs: number | ((v: T) => number), fn: () => Promise<T>, fresh = false): Promise<T> {
    if (!this.pol(pid)) return this.guard.run(pid, key, fn);
    return this.cache.wrap(key, ttlMs, () => this.guard.run(pid, key, fn), fresh);
  }

  /** One provider's failure (or slowness) never hides the others' results; failures come back as structured errors for the UI. */
  private async fanOut<T>(only: ProviderId[] | undefined, fn: (p: CatalogProvider) => Promise<{ value: T; stale: boolean }>): Promise<{ ok: T[]; errors: ProviderError[] }> {
    const ps = this.providers.filter((p) => !only?.length || only.includes(p.id));
    const settled = await Promise.allSettled(ps.map(fn));
    const ok: T[] = [], errors: ProviderError[] = [];
    settled.forEach((s, i) => {
      if (s.status === 'fulfilled') { ok.push(s.value.value); if (s.value.stale) errors.push({ provider: ps[i]!.id, code: 'unavailable', stale: true, message: `${ps[i]!.attribution.label} is not responding; showing saved results` }); }
      else errors.push(toProviderError(ps[i]!.id, s.reason));
    });
    return { ok, errors };
  }

  async search(q: string, opts: { providers?: ProviderId[]; playableOnly?: boolean; signal?: AbortSignal } = {}): Promise<Result<Track[]>> {
    const { ok, errors } = await this.fanOut(opts.providers, (p) => this.memoS(p.id, `search:${p.id}:${q.toLowerCase()}`, this.ttl(p.id), (sig) => p.searchTracks(q, undefined, sig), opts.signal));
    // Spotify results are kept apart: never merged with another provider's copy (no cross-class alternates), and always listed after the rest.
    const all = ok.flat(), isSp = (t: Track) => providerPolicy(t.provider).queueClass === 'spotify';
    let items = [...rank(dedupeTracks(all.filter((t) => !isSp(t))), q), ...rank(dedupeTracks(all.filter(isSp)), q)];
    if (opts.playableOnly) items = items.filter((t) => t.playback.kind !== 'none');
    return { items, errors, providers: this.status() };
  }

  /** Album/artist search: only providers whose upstream supports it take part. */
  async searchKind(q: string, kind: 'album' | 'artist', opts: { providers?: ProviderId[]; signal?: AbortSignal } = {}): Promise<Result<Array<Omit<Album, 'tracks'> | ArtistCard>>> {
    const { ok, errors } = await this.fanOut(opts.providers, async (p) => {
      const fn: ((q: string, limit?: number, signal?: AbortSignal) => Promise<Array<Omit<Album, 'tracks'> | ArtistCard>>) | undefined = kind === 'album' ? p.searchAlbums?.bind(p) : p.searchArtists?.bind(p);
      return fn ? this.memoS(p.id, `search:${kind}:${p.id}:${q.toLowerCase()}`, this.ttl(p.id), (sig) => fn(q, undefined, sig), opts.signal) : { value: [], stale: false };
    });
    return { items: ok.flat(), errors, providers: this.status() };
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
    const v = await this.memo(p.id, `${kind}:${id}`, this.ttl(p.id), async () => pick(p, pid), fresh);
    if (!v) throw new NotFound(`${kind} ${id} not found`);
    return v;
  }

  async track(id: string, fresh = false): Promise<Track> {
    const t = await this.one<Track>(id, 'track', (p, pid) => p.getTrack(pid), fresh);
    return this.enrich(t);
  }

  /**
   * Best-effort MusicBrainz / Cover Art Archive enrichment: only fills what the provider left out (artwork, release date, recording id), never
   * overrides provider data, never touches Spotify items (its policy forbids altering Spotify metadata/art), and never fails the request.
   */
  private async enrich(t: Track): Promise<Track> {
    if (!this.mb || t.provider === 'spotify' || (t.artworkUrl && t.mbid)) return t;
    const mb = this.mb;
    try {
      const key = t.isrc ? `mb:isrc:${t.isrc}` : `mb:rec:${t.title.toLowerCase()}|${(t.artists[0]?.name ?? '').toLowerCase()}|${Math.round(t.durationMs / 3000)}`;
      const e = await this.cache.wrap(key, (v: { releaseMbid?: string }) => (v.releaseMbid ? 7 * 24 * HOUR : 24 * HOUR), () => this.guard.run('musicbrainz', key, async () => {
        const byIsrc = t.isrc ? await mb.byIsrc(t.isrc) : {};
        // An ISRC can resolve to a recording with no release (so no cover); the strict title/artist/duration search can still find one.
        return byIsrc.releaseMbid ? byIsrc : { ...byIsrc, ...(await mb.matchRecording({ title: t.title, artist: t.artists[0]?.name ?? '', durationMs: t.durationMs })), ...(byIsrc.mbid ? { mbid: byIsrc.mbid } : {}) };
      }));
      const out: Track = { ...t, mbid: t.mbid ?? e.mbid, releaseDate: t.releaseDate ?? e.releaseDate };
      if (!out.artworkUrl && (e.releaseMbid || e.releaseGroupMbid)) {
        const ck = `caa:${e.releaseMbid ?? ''}:${e.releaseGroupMbid ?? ''}`;
        // Only definite answers are cached ("found" 30 days, "missing" 7 days); an outage or rate limit throws so it is retried next time.
        const c = await this.cache.wrap(ck, (v: { status: string }) => (v.status === 'found' ? 30 * 24 * HOUR : 7 * 24 * HOUR), async () => {
          const r = await mb.cover(e.releaseMbid, e.releaseGroupMbid);
          if (r.status === 'outage' || r.status === 'rate_limited') throw new HttpError(r.status === 'rate_limited' ? 429 : 503, `Cover Art Archive: ${r.status}`);
          return r;
        });
        if (c.status === 'found') { out.artworkUrl = c.url; out.artworkSource = 'Cover Art Archive'; }
      }
      return out;
    } catch { return t; }
  }
  album(id: string): Promise<Album> { return this.one<Album>(id, 'album', (p, pid) => p.getAlbum(pid)); }
  artist(id: string): Promise<Artist> { return this.one<Artist>(id, 'artist', (p, pid) => p.getArtist(pid)); }
  playlist(id: string): Promise<Playlist> { return this.one<Playlist>(id, 'playlist', (p, pid) => p.getPlaylist(pid)); }

  async home(): Promise<{ shelves: AlbumShelf[]; popular?: TrackShelf; artists?: ArtistShelf; errors: ProviderError[] }> {
    // The extra shelves are best-effort: a failure there never hides the albums or adds a second error banner.
    const [shelves, pop, feat] = await Promise.all([
      this.fanOut(undefined, (p) => this.memoS(p.id, `shelf:${p.id}`, this.ttl(p.id), () => p.getNewReleases())),
      this.fanOut(undefined, async (p) => (p.getPopularTracks ? this.memoS(p.id, `popular:${p.id}`, this.ttl(p.id), () => p.getPopularTracks!()) : { value: null, stale: false })),
      this.fanOut(undefined, async (p) => (p.getFeaturedArtists ? this.memoS(p.id, `featured:${p.id}`, this.ttl(p.id), () => p.getFeaturedArtists!()) : { value: null, stale: false })),
    ]);
    return { shelves: shelves.ok.filter((s): s is AlbumShelf => !!s), popular: pop.ok.find((s): s is TrackShelf => !!s), artists: feat.ok.find((s): s is ArtistShelf => !!s), errors: shelves.errors };
  }
}

/**
 * Relevance: exact title+artist first, then exact title, title starts-with, contains; originals before live/remix/cover variants unless the
 * query asks for that variant; playable before metadata-only on a tie. Stable, so provider order breaks remaining ties.
 */
export function rank(items: Track[], q: string): Track[] {
  const nq = normalize(q), wantTags = versionTags(q), QUALITY: Record<string, number> = { full: 2, spotify: 1, none: 0 };
  const score = (t: Track) => {
    const nt = normalize(t.title), na = normalize(t.artists.map((a) => a.name).join(' '));
    let s = 0;
    if (nt === nq) s += 100; else if (nq === `${nt} ${na}` || nq === `${na} ${nt}`) s += 110; else if (nt.startsWith(nq)) s += 60; else if (nt.includes(nq)) s += 40; else if (nq.split(' ').every((w) => `${nt} ${na}`.includes(w))) s += 30;
    if (na && nq.includes(na)) s += 25;
    const tags = versionTags(t.title);
    if (tags.length && tags.join() !== wantTags.join()) s -= 20;   // a live/remix/cover is not what a plain query means
    return s * 10 + QUALITY[t.playback.kind]!;
  };
  return items.map((t, i) => ({ t, i, s: score(t) })).sort((a, b) => b.s - a.s || a.i - b.i).map((x) => x.t);
}

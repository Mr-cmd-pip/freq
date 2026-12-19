import { Hono } from 'hono';
import type { CatalogProvider, ProviderId } from '@freq/shared';
import { userFromRequest } from './auth';
import { Catalog, NotFound } from './catalog';
import type { Config } from './config';
import { createCache, type Db } from './db';
import { Http, HttpError } from './http';
import { synthWav } from './mockAudio';
import { AudiusProvider } from './providers/audius';
import { JamendoProvider } from './providers/jamendo';
import { artSvg, MOCK_TRACKS, MockProvider } from './providers/mock';
import { MusicBrainz } from './providers/musicbrainz';
import { SpotifyProvider } from './providers/spotify';
import { LrclibClient, MusixmatchClient } from './lyrics/clients';
import { LyricsService } from './lyrics/service';
import { registerAccountRoutes } from './routes/account';
import { registerSpotifyRoutes } from './routes/spotify';
import { SpotifyAuth } from './spotifyAuth';
import { apiHeaders, describeError, maxBody, rateLimit, registerMonitoring } from './security';
import { sql } from 'drizzle-orm';

export function buildProviders(cfg: Config): CatalogProvider[] {
  if (cfg.offlineDemo) return [new MockProvider()];
  const ps: CatalogProvider[] = [];
  if (cfg.jamendoClientId) ps.push(new JamendoProvider(cfg.jamendoClientId, new Http({ userAgent: 'Freq/0.1' })));
  if (cfg.audiusEnabled) ps.push(new AudiusProvider());
  return ps;
}

export interface AppDeps { lrclib?: LrclibClient; musixmatch?: MusixmatchClient; spotifyHttp?: Http }

/** The whole API as a Hono app: no Node APIs and no filesystem, so it runs on Workers/Pages Functions and under Node (tests). */
export function buildApp(cfg: Config, db: Db, providers = buildProviders(cfg), deps: AppDeps = {}) {
  const app = new Hono();
  const catalog = new Catalog(providers, createCache(db), cfg.offlineDemo ? undefined : new MusicBrainz(cfg.mbContact), new Set(), undefined, cfg.cache);
  const lyrics = new LyricsService(createCache(db), deps.lrclib ?? new LrclibClient(), deps.musixmatch ?? (cfg.musixmatchKey ? new MusixmatchClient(cfg.musixmatchKey) : undefined));
  const spotifyHttp = deps.spotifyHttp ?? new Http({ userAgent: 'Freq/0.1' });
  const spotifyAuth = new SpotifyAuth(cfg, db, spotifyHttp);

  // Hardening (Phase 9): headers on every API response, a body-size cap, and per-isolate rate limits (see security.ts for what "per-isolate" means).
  app.use('/api/*', apiHeaders);
  app.use('/api/*', maxBody(64_000));
  app.use('/api/auth/*', rateLimit('auth', 20));
  app.use('/api/spotify/*', rateLimit('spotify', 120));
  app.use('/api/me/*', rateLimit('account', 240));
  app.use('/api/search', rateLimit('search', 90));
  app.use('/api/lyrics', rateLimit('lyrics', 90));
  registerMonitoring(app as never);
  registerAccountRoutes(app, db, cfg, Date.now, (u) => (u.spotifyId && cfg.spotifyContent ? new SpotifyProvider(() => spotifyAuth.accessTokenFor(u.id), spotifyHttp) : null));
  registerSpotifyRoutes(app, db, cfg, spotifyAuth, spotifyHttp);

  /** Base catalog, plus Spotify for requests from a user who connected it. */
  const catalogFor = async (req: Request): Promise<Catalog> => {
    const u = await userFromRequest(db, req);
    return cfg.spotifyContent && u?.spotifyId && u.spotifyRefreshEnc && spotifyAuth.enabled ? catalog.scoped([new SpotifyProvider(() => spotifyAuth.accessTokenFor(u.id), spotifyHttp)]) : catalog;
  };

  app.onError((e, c) => {
    if (e instanceof NotFound) return c.json({ error: e.message }, 404);
    if (e instanceof HttpError && e.status) {
      const status = ([401, 403, 404, 429, 400].includes(e.status) ? e.status : 502) as 401 | 403 | 404 | 429 | 400 | 502;
      if (e.retryAfterMs) c.header('Retry-After', String(Math.ceil(e.retryAfterMs / 1000)));
      return c.json({ error: e.message }, status);
    }
    console.error(describeError(e));   // one redacted line, never the raw error object
    return c.json({ error: 'Internal error' }, 500);
  });

  /** `?deep=1` also checks the database. Never reports configuration or secrets. */
  app.get('/api/health', async (c) => {
    if (c.req.query('deep') !== '1') return c.json({ ok: true });
    const t0 = Date.now(); let dbOk = true;
    try { await db.run(sql`select 1`); } catch { dbOk = false; }
    return c.json({ ok: dbOk, db: dbOk ? 'ok' : 'error', dbMs: Date.now() - t0 }, dbOk ? 200 : 503);
  });
  app.get('/api/providers', async (c) => c.json({ offlineDemo: cfg.offlineDemo, providers: (await catalogFor(c.req.raw)).providers.map((p) => p.attribution), status: (await catalogFor(c.req.raw)).status() }));
  app.get('/api/search', async (c) => {
    const q = c.req.query('q')?.trim();
    if (!q) return c.json({ error: 'q is required' }, 400);
    const kind = c.req.query('type');
    if (kind === 'album' || kind === 'artist') return c.json(await (await catalogFor(c.req.raw)).searchKind(q.slice(0, 200), kind, { signal: c.req.raw.signal, providers: c.req.query('providers')?.split(',').filter(Boolean) as ProviderId[] }));
    return c.json(await (await catalogFor(c.req.raw)).search(q.slice(0, 200), { signal: c.req.raw.signal, providers: c.req.query('providers')?.split(',').filter(Boolean) as ProviderId[], playableOnly: c.req.query('playable') === '1' }));
  });
  app.get('/api/tracks/:id', async (c) => c.json(await (await catalogFor(c.req.raw)).track(c.req.param('id'), c.req.query('fresh') === '1')));
  app.get('/api/albums/:id', async (c) => c.json(await (await catalogFor(c.req.raw)).album(c.req.param('id'))));
  app.get('/api/artists/:id', async (c) => c.json(await (await catalogFor(c.req.raw)).artist(c.req.param('id'))));
  app.get('/api/playlists/:id', async (c) => c.json(await (await catalogFor(c.req.raw)).playlist(c.req.param('id'))));
  app.get('/api/home', async (c) => c.json(await (await catalogFor(c.req.raw)).home()));
  app.get('/api/lyrics', async (c) => {
    const { id, title, artist, album, durationMs } = c.req.query();
    if (!id || !title || !artist || !Number(durationMs)) return c.json({ error: 'id, title, artist and durationMs are required' }, 400);
    return c.json({ ...(await lyrics.get({ id, title: title.slice(0, 200), artist: artist.slice(0, 200), album: album?.slice(0, 200), durationMs: Number(durationMs) })), reportUrl: `${cfg.reportUrl}?track=${encodeURIComponent(id)}` });
  });

  // Offline demo assets (original, synthesized). Only meaningful with OFFLINE_DEMO.
  const wavs = new Map<number, Uint8Array<ArrayBuffer>>();
  app.get('/api/mock/audio/:n', (c) => {
    const n = Number(c.req.param('n').replace('.wav', '')), m = MOCK_TRACKS.find((t) => t.n === n);
    if (!m) return c.json({ error: 'no such demo track' }, 404);
    if (!wavs.has(n)) wavs.set(n, synthWav(m.sec, n));
    const buf = wavs.get(n)!, r = /^bytes=(\d+)-(\d*)$/.exec(c.req.header('range') ?? '');
    const h = { 'Content-Type': 'audio/wav', 'Accept-Ranges': 'bytes' };
    if (!r) return new Response(buf, { headers: { ...h, 'Content-Length': String(buf.length) } });
    const start = Number(r[1]), end = Math.min(r[2] ? Number(r[2]) : buf.length - 1, buf.length - 1);
    if (start > end) return new Response(null, { status: 416, headers: { ...h, 'Content-Range': `bytes */${buf.length}` } });
    return new Response(buf.subarray(start, end + 1), { status: 206, headers: { ...h, 'Content-Range': `bytes ${start}-${end}/${buf.length}`, 'Content-Length': String(end - start + 1) } });
  });
  app.get('/api/mock/art/:hue', (c) => c.body(artSvg(Number(c.req.param('hue').replace('.svg', '')) || 0), 200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=86400' }));

  return app;
}

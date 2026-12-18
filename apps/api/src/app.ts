import cors from '@fastify/cors';
import Fastify from 'fastify';
import type { CatalogProvider, ProviderId } from '@freq/shared';
import { Catalog, NotFound } from './catalog';
import type { Config } from './config';
import { createCache, openDb } from './db';
import { Http, HttpError } from './http';
import { synthWav } from './mockAudio';
import { AudiusProvider } from './providers/audius';
import { DeezerProvider } from './providers/deezer';
import { ITunesProvider } from './providers/itunes';
import { JamendoProvider } from './providers/jamendo';
import { artSvg, MOCK_TRACKS, MockProvider } from './providers/mock';
import { MusicBrainz } from './providers/musicbrainz';
import { LrclibClient, MusixmatchClient } from './lyrics/clients';
import { LyricsService } from './lyrics/service';
import { registerAccountRoutes } from './routes/account';
import { registerSpotifyRoutes } from './routes/spotify';
import { SpotifyProvider } from './providers/spotify';
import { SpotifyAuth } from './spotifyAuth';
import { userFromRequest } from './auth';

export function buildProviders(cfg: Config): CatalogProvider[] {
  if (cfg.offlineDemo) return [new MockProvider()];
  const ps: CatalogProvider[] = [new DeezerProvider(new Http({ userAgent: 'Freq/0.1' })), new ITunesProvider(new Http({ userAgent: 'Freq/0.1' }))];
  if (cfg.jamendoClientId) ps.push(new JamendoProvider(cfg.jamendoClientId, new Http({ userAgent: 'Freq/0.1' })));
  if (cfg.audiusEnabled) ps.push(new AudiusProvider(new Http({ userAgent: 'Freq/0.1' })));
  return ps;
}

export function buildApp(cfg: Config, providers = buildProviders(cfg), lyricsDeps?: { lrclib?: LrclibClient; musixmatch?: MusixmatchClient; spotifyHttp?: Http }) {
  const app = Fastify({ logger: process.env.NODE_ENV !== 'test' && !process.env.VITEST, trustProxy: cfg.trustProxy });
  const db = openDb(cfg.dbPath);
  const catalog = new Catalog(providers, createCache(db), cfg.offlineDemo ? undefined : new MusicBrainz(cfg.mbContact));
  const cache = createCache(db);
  const lyrics = new LyricsService(cache, lyricsDeps?.lrclib ?? new LrclibClient(), lyricsDeps?.musixmatch ?? (cfg.musixmatchKey ? new MusixmatchClient(cfg.musixmatchKey) : undefined));
  app.register(cors, { origin: cfg.webOrigins, methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'] });
  registerAccountRoutes(app, db);
  const spotifyHttp = lyricsDeps?.spotifyHttp ?? new Http({ userAgent: 'Freq/0.1' });
  const spotifyAuth = new SpotifyAuth(cfg, db, spotifyHttp);
  registerSpotifyRoutes(app, db, cfg, spotifyAuth, spotifyHttp);
  /** Base catalog, plus Spotify for requests from a user who connected it. */
  const catalogFor = (req: import('fastify').FastifyRequest): Catalog => {
    const u = userFromRequest(db, req);
    return u?.spotifyId && u.spotifyRefreshEnc && spotifyAuth.enabled ? catalog.scoped([new SpotifyProvider(() => spotifyAuth.accessTokenFor(u.id), spotifyHttp)]) : catalog;
  };

  app.setErrorHandler((e: Error, _req, reply) => {
    if (e instanceof NotFound) return reply.code(404).send({ error: e.message });
    if (e instanceof HttpError && e.status) {
      const status = [401, 403, 404, 429].includes(e.status) ? e.status : e.status === 400 ? 400 : 502;
      if (e.retryAfterMs) reply.header('Retry-After', Math.ceil(e.retryAfterMs / 1000));
      return reply.code(status).send({ error: e.message });
    }
    const client = (e as { statusCode?: number }).statusCode; // Fastify's own 4xx (bad JSON, etc.)
    return reply.code(client && client >= 400 && client < 500 ? client : 500).send({ error: client && client < 500 ? e.message : 'Internal error' });
  });

  app.get('/api/health', async () => ({ ok: true }));
  app.get('/api/providers', async (req) => ({ offlineDemo: cfg.offlineDemo, providers: catalogFor(req).providers.map((p) => p.attribution) }));
  app.get<{ Querystring: { q?: string; providers?: string; playable?: string } }>('/api/search', async (req, reply) => {
    const q = req.query.q?.trim();
    if (!q) return reply.code(400).send({ error: 'q is required' });
    return catalogFor(req).search(q.slice(0, 200), { providers: req.query.providers?.split(',').filter(Boolean) as ProviderId[], playableOnly: req.query.playable === '1' });
  });
  app.get<{ Params: { id: string }; Querystring: { fresh?: string } }>('/api/tracks/:id', (req) => catalogFor(req).track(req.params.id, req.query.fresh === '1'));
  app.get<{ Params: { id: string } }>('/api/albums/:id', (req) => catalogFor(req).album(req.params.id));
  app.get<{ Params: { id: string } }>('/api/artists/:id', (req) => catalogFor(req).artist(req.params.id));
  app.get<{ Params: { id: string } }>('/api/playlists/:id', (req) => catalogFor(req).playlist(req.params.id));
  app.get<{ Querystring: { id?: string; title?: string; artist?: string; album?: string; durationMs?: string } }>('/api/lyrics', async (req, reply) => {
    const { id, title, artist, album, durationMs } = req.query;
    if (!id || !title || !artist || !Number(durationMs)) return reply.code(400).send({ error: 'id, title, artist and durationMs are required' });
    return { ...(await lyrics.get({ id, title: title.slice(0, 200), artist: artist.slice(0, 200), album: album?.slice(0, 200), durationMs: Number(durationMs) })), reportUrl: `${cfg.reportUrl}?track=${encodeURIComponent(id)}` };
  });
  app.get('/api/home', (req) => catalogFor(req).home());

  // Offline demo assets (original, synthesized).
  const wavs = new Map<number, Buffer>();
  app.get<{ Params: { n: string } }>('/api/mock/audio/:n', async (req, reply) => {
    const n = Number(req.params.n.replace('.wav', '')), m = MOCK_TRACKS.find((t) => t.n === n);
    if (!m) return reply.code(404).send({ error: 'no such demo track' });
    if (!wavs.has(n)) wavs.set(n, synthWav(m.sec, n));
    const buf = wavs.get(n)!, r = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
    reply.header('Content-Type', 'audio/wav').header('Accept-Ranges', 'bytes');
    if (!r) return reply.send(buf);
    const start = Number(r[1]), end = Math.min(r[2] ? Number(r[2]) : buf.length - 1, buf.length - 1);
    if (start > end) return reply.code(416).header('Content-Range', `bytes */${buf.length}`).send();
    return reply.code(206).header('Content-Range', `bytes ${start}-${end}/${buf.length}`).send(buf.subarray(start, end + 1));
  });
  app.get<{ Params: { hue: string } }>('/api/mock/art/:hue', async (req, reply) =>
    reply.header('Content-Type', 'image/svg+xml').header('Cache-Control', 'public, max-age=86400').send(artSvg(Number(req.params.hue.replace('.svg', '')) || 0)));
  return app;
}

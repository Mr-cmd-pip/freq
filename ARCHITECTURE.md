# Freq — architecture

```
freq/
├─ packages/shared/   types, dedupe + lyrics: LRC / Enhanced-LRC / TTML parsers, word-timing estimator, timeline (gap insertion, current-line lookup)
├─ apps/api/          Hono API (a Cloudflare Pages Function) + D1 cache. All third-party calls and all secrets live here.
│  └─ src/providers/  deezer · itunes · jamendo · audius · musicbrainz(+CAA enrichment) · mock   (spotify: Stage 3)
├─ apps/web/          React + Vite + Tailwind v4 + Zustand + Framer Motion
│  └─ src/player/     PlaybackAdapter → HtmlAudioAdapter (Spotify adapter: Stage 3), store/engine, rAF clock, Media Session, shortcuts
├─ e2e/               Playwright (runs against the offline demo catalog)
└─ fixtures/          real Deezer / iTunes / LRCLIB responses used by provider tests
```

**Request path.** Browser → `/api/*` (Vite proxy in dev; same-origin Pages Function in prod) → `Catalog` → providers (each with its own `Http` lane: bounded concurrency, exponential backoff, `Retry-After`) → D1 cache (Drizzle) with TTLs.

**Catalog.** `CatalogProvider` = searchTracks / getTrack / getAlbum / getArtist / getNewReleases / getPlaylist. Providers normalize to `Track` (durations always **ms**) with a `playback` descriptor: `full | preview | spotify | none(reason)`. Search fans out with `allSettled`: one provider failing never hides the others, and failures are returned as `errors[]` and shown in the UI. Results are merged by ISRC, then normalized title + primary artist + duration ±3 s; the best-playable copy wins and the others stay in `alternates`.

**Playback.** `PlaybackAdapter` interface; two HTML5 adapters allow crossfade (equal-power ramp). One `PlaybackClock` (rAF + `performance.now()` interpolation over `audio.currentTime`, snap on seek, hold on stall) is exposed as `playbackClock` for the lyrics view. A track with `none` (or `spotify` without a Premium session) is shown as *Not playable* with the reason — never silently skipped when you click it.

**Findings that shaped the design (verified against live APIs, 2026-12-18).**
- Deezer `/editorial/0/releases` returns `{"data":[],"total":0}` → Home uses `/chart/0/albums`, labelled "Trending albums", with a note saying so. The editorial feed is still tried first.
- Deezer preview URLs are signed and expire ~15 min after issue → Deezer cache TTL is 5 min and the player re-fetches a track once (`?fresh=1`) if its audio errors.
- Deezer returns HTTP 200 + `{error}` for quota errors → mapped to 429.

**Lyrics rendering (apps/web/src/lyrics).** Lines are rendered once. Per-line blur/opacity/scale come from CSS `calc()` over `--i` (line index) and a single `--a` (active index) on the list, so a line change is one style write plus `data-s` attribute flips; only the words of live lines get a per-frame `--p` (0..1) that drives the gradient sweep. Line offsets are measured once per layout (ResizeObserver) and the auto-scroll is a spring over them. Manual wheel/touch/key input pauses it (resumes after 3 s idle or via "Jump to current"). The clock is `playbackClock` (see Playback) plus a per-track offset stored in localStorage.

**Perf finding.** An animated `filter: blur()` backdrop cost ~80 ms/frame under software compositing (A/B measured: 60 fps without it, ~11 fps with). The backdrop now uses radial-gradient blobs stepped at ~4 Hz instead.

**Accounts & library (Stage 3).** `schema.ts` holds users / sessions / likes / saved_albums / playlists / playlist_items / history (`IF NOT EXISTS` at boot; add real migrations before the first production schema change). Tracks/albums are stored as JSON snapshots (so the library renders without re-querying providers that may be down or expired); only `id` is trusted and snapshots are size-capped. Sessions are random 32-byte bearer tokens stored as sha256. Passwords use scrypt; login always does the hash work so timing doesn't reveal which emails exist.

**Spotify.** Per-user, never shared: `Catalog.scoped([SpotifyProvider])` builds a request-local catalog whose Spotify results bypass the shared cache (they depend on whose token was used). `SpotifyAuth` does the PKCE exchange and refresh (refresh tokens AES-256-GCM encrypted; rotated tokens re-stored; a revoked token disconnects cleanly). The web `SpotifyAdapter` wraps the Web Playback SDK: the SDK reports position snapshots, so `currentTime` is extrapolated from the last snapshot, and "ended" is inferred (paused at 0 while the clock was within 3 s of the end) because the SDK has no ended event. `Http` now fails fast on a `Retry-After` over 10 s and the API passes 429 + `Retry-After` through, so the UI can say "retry in 45 s" instead of hanging.

**Cloudflare (Stage 5).** The API is a Hono app (`apps/api/src/app.ts`, no Node APIs) mounted as a Pages Function; D1 via `drizzle-orm/d1`. Consequences that shaped the code: every query is awaited and there are no transactions (D1 has none; multi-step writes are ordered so a partial failure is harmless); playlist reorder is one `UPDATE … json_each(?)` because D1 caps bound parameters at 100; crypto is Web Crypto only; schema comes from `migrations/`, not boot-time DDL. Password accounts were removed (Workers Free has 10 ms CPU/request, far below the cost of a safe password hash), so accounts are Spotify (PKCE) plus an offline-demo-only throwaway sign-in. Unit tests run against a real local D1 (miniflare, via wrangler's `getPlatformProxy`), and Playwright starts `wrangler pages dev`, so tests exercise the same workerd runtime as production — but not Cloudflare's CPU/subrequest limits.

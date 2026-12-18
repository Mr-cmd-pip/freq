# Freq

Web music streaming: Spotify-style catalog, Apple Music-style synced lyrics. See [ARCHITECTURE.md](ARCHITECTURE.md).

> Status: **Stage 4 of 4 done** — catalog, search, playback, synced lyrics, Spotify accounts, library, playlists, installable PWA, Cloudflare Pages + D1 deploy. See *Known limits* at the bottom.

## Run

```bash
npm install
cp .dev.vars.example .dev.vars   # optional — the app works with no keys
npm run dev                      # API (wrangler pages dev, local D1) :8787 + web http://127.0.0.1:5173
```

Set `OFFLINE_DEMO=true` in `.dev.vars` for the demo catalog with synthesized audio and a demo sign-in (no network, no Spotify). The API runs exactly as it does in production: as a Cloudflare Pages Function on workerd with a local D1 database in `.wrangler/` (gitignored). Requires Node ≥ 20 (developed on 26).

## Check

```bash
npm run lint                  # eslint + tsc for web, api, shared
npm test                      # vitest (shared parsers/timeline, api, web clock)
PLAYWRIGHT_BROWSERS_PATH=$PWD/.browsers npx playwright install chromium   # once, installs inside the repo
npm run e2e                   # Playwright (real Pages Function on workerd + local D1, offline demo catalog); writes e2e/screenshots/ and e2e/perf-report.json
```

## Keys

Local: `.dev.vars` (gitignored). Production: Cloudflare Pages variables/secrets. The browser only calls `/api`; keys never reach it.

| Variable | Needed for | Where to get it |
|---|---|---|
| *(none)* | MusicBrainz + Cover Art Archive (metadata/artwork only), demo catalog (plus Jamendo if `JAMENDO_CLIENT_ID` is set) | — |
| `OFFLINE_DEMO` | `true` = demo catalog + demo sign-in (never in production) | — |
| `JAMENDO_CLIENT_ID` | Full-length Creative Commons tracks | https://devportal.jamendo.com (free; non-commercial use) |
| `MB_CONTACT` | MusicBrainz User-Agent contact (URL or email) | yours |
| `AUDIUS_ENABLED` | `true` = also search Audius (independent artists, full streams). **Off by default**: enabling means accepting Audius's API Terms; results are never cached | [PROVIDER_REPORT.md](PROVIDER_REPORT.md) |
| `MUSIXMATCH_API_KEY` | optional lyrics fallback (plain text) | https://developer.musixmatch.com |
| `SPOTIFY_CLIENT_ID` | Spotify login, library, Web Playback SDK (PKCE — no client secret) | https://developer.spotify.com/dashboard |
| `SPOTIFY_CONTENT` | `false` switches Spotify music (search, playback, library hydration) off while Spotify **sign-in** keeps working. Default on. | compliance kill switch |
| `CACHE_TTL_MIN_JAMENDO` / `CACHE_STALE_MIN_JAMENDO` | Jamendo metadata cache lifetime / how long a saved copy may stand in during an outage, in minutes (defaults 30 / 30; policy caps stale at 60) | `packages/shared/src/policy.ts` |
| `SPOTIFY_REDIRECT_URI` | must match the dashboard exactly | dev default `http://127.0.0.1:5173/spotify/callback` |
| `SESSION_SECRET` | **required for Spotify**: encrypts stored refresh tokens. Spotify stays off without it | `openssl rand -hex 32` |
| `REPORT_URL` / `VITE_REPORT_EMAIL` | the lyrics/content report (DMCA) contact | yours |

## Sources & licensing

**Player:** click the artwork or title in the mini-player (or press `E`) for the full-screen Now Playing view: large artwork, a slowly drifting backdrop built from the artwork's own colors, and the same controls. **Focus mode** (`F`, or the button) hides everything but the song and a hairline progress bar after 3 s idle; any pointer, key or touch brings the controls back, `Esc` steps out. It also asks the browser for real full-screen (best effort). Motion stops under `prefers-reduced-motion`.

**Lyrics:** open them from the mini-player (side panel) or inside the full-screen player (`L`, or the Lyrics button) for the immersive view: large word-by-word karaoke lyrics next to the controls. Every lyric surface states its sync quality in words, not just color: **Word-synced** (the source times each word), **Line-synced** (the source times whole lines; word timing is estimated), or **Not synced** (plain text), plus the source and any timing adjustment you made. Focus mode works with it too: only the lyrics and song stay on screen.

**Local files** (`/local`): play audio from your own device (mp3, m4a, aac, flac, ogg/opus, wav; whatever your browser can decode) with your own `.lrc`, `.ttml` or `.txt` lyrics, paired by file name or attached from the lyrics panel. Everything stays in the browser: audio plays from a `blob:` URL, lyric files are parsed client-side, nothing is uploaded, liked, or added to history, and it is forgotten when the tab closes. Not read: embedded ID3/cover art (titles come from `Artist - Title` file names).

Freq streams only audio its sources allow: Creative Commons full tracks (Jamendo, shown with the CC license). It never scrapes or rips audio from YouTube, Spotify or anyone else. Attribution is on the Credits page and on detail pages.

## Lyrics

`GET /api/lyrics` chain: demo lyrics → DB cache → LRCLIB (exact match, then search within ±3 s of the duration) → Musixmatch (only if keyed and LRCLIB has nothing) → plain text → "no lyrics". Everything is normalized into `{ type: word | line | static, source, syncQuality, lines[{ start, end, agent, isBackground, words[] }] }` by the parsers in `packages/shared` (LRC, Enhanced LRC, TTML). Line-only timing gets estimated word timings (by character weight) and is labelled "word timing estimated". Lyrics are cached per track (7 days; misses 1 day) only to serve playback, always show their source, and link to a report/DMCA page (`REPORT_URL`, or `/report` with `VITE_REPORT_EMAIL`).

Demo tracks cover every format: `mock:1` word-synced TTML (duet, backing vocals, instrumental break), `mock:2` Enhanced LRC, `mock:3` LRC, `mock:4` plain text, `mock:5/6` none. Press **L** to toggle the lyrics panel.

## Accounts, library, Spotify

- **Accounts are Spotify accounts.** There are no passwords: nothing to hash, leak or reset. (Email accounts were dropped because a safe password hash costs far more than the 10 ms CPU limit on Workers Free. Offline-demo servers add a throwaway "demo listener" sign-in for trying the app and for tests.)
- **Sessions:** random 32-byte bearer tokens, stored hashed (SHA-256) in D1, 30 days, kept in the browser's `localStorage` (a documented tradeoff). Every library query is scoped to the signed-in user; playlist reorders must be an exact permutation of that playlist's items.
- **Library:** liked songs, saved albums, playlists (drag to reorder, or ↑/↓ buttons), recently played (last 50, unique).
- **Spotify:** Authorization Code + PKCE. The browser sends `code` + `code_verifier` to `POST /api/auth/spotify`; the server exchanges it, stores the refresh token AES-GCM-encrypted, and gives the browser only a short-lived access token for the Web Playback SDK. Full playback needs **Premium**, detected when the SDK reports `account_error` (not readable from `/me` in this API tier).
- **Spotify Development Mode:** only the app owner plus up to 5 allow-listed users can use the API; a 403 is surfaced with that explanation. Not used: recommendations, audio-features, `preview_url`, top-tracks (none exist in this tier). Search is capped at 10 results; Spotify-owned editorial playlists 404 and say so.
- **Personal tier rules (from Spotify's guidance):** only the app owner plus up to 5 users added under *User Management* can use it (anyone else gets 403 even after a successful login); **the app owner needs Premium or every request 403s**; other users need Premium only for playback. Quotas are shared across your developer account: a 429 with `reason: QUOTA_EXCEEDED` is not retried and pauses Spotify calls for 15 minutes; other 429s honour `Retry-After` (fails fast above 10 s). 403 messages list the likely causes. Redirect URIs must be HTTPS or a loopback IP (`http://127.0.0.1:PORT/...`), never `localhost`; Freq refuses to enable Spotify with an invalid one. Scopes requested: `streaming`, `user-read-email`, `user-read-private` (the Web Playback SDK requires these three), `user-library-read`, `playlist-read-private`, `user-modify-playback-state`. For commercial use or more users, apply at https://developer.spotify.com/business/apply.
- **Spotify content & terms:** Spotify search/catalog results are never put in the shared cache. Tracks a user likes, adds to a playlist or plays are stored as small snapshots (title, artists, album, artwork URL) so their own library can render without Spotify; this is a judgment call about "only as strictly necessary" (the alternative is storing ids only and re-fetching). Spotify content is never used to train or feed any ML/AI model.
- **Setup:** create a Spotify app, add redirect URI `http://127.0.0.1:5173/spotify/callback` (and your production `https://…/spotify/callback`), set `SPOTIFY_CLIENT_ID` and `SESSION_SECRET`, open the app at `http://127.0.0.1:5173` (not `localhost`).

## PWA

Installable (manifest + icons, incl. maskable) with a small service worker (`apps/web/public/sw.js`, production builds only). It caches the **app shell** so the app opens offline with an "offline" banner; it deliberately never caches `/api` (music, lyrics, library are live) and never touches audio. Offline *listening* is not supported. Bump `VERSION` in `sw.js` if you change its caching rules.

## Deploy (Cloudflare Pages + D1, one project)

The web app and the API deploy together: static files plus a Pages Function (`functions/api/[[path]].ts`) serving `/api/*` on the same origin (no CORS). The database is D1.

```bash
npx wrangler login                                   # browser step
npx wrangler d1 create freq                          # copy the database_id into wrangler.toml
npm run db:migrate:remote                            # applies migrations/0001_init.sql to the real D1
npx wrangler pages project create freq --production-branch main
npx wrangler pages secret put SESSION_SECRET --project-name freq       # paste: openssl rand -hex 32
npx wrangler pages secret put SPOTIFY_CLIENT_ID --project-name freq    # optional (Spotify)
npm run deploy                                       # builds the web app and uploads dist + functions
```

Then: add `https://<project>.pages.dev/spotify/callback` (or your domain) as a Redirect URI in the Spotify dashboard and set `SPOTIFY_REDIRECT_URI` to it (`wrangler.toml` `[vars]` or the dashboard). Do **not** set `OFFLINE_DEMO` in production.

Smoke-check production: `/api/health` → search → play a track → lyrics → sign in with Spotify → like → reload (still liked) → install the app / go offline.

**Workers Free limits that matter** (checked against Cloudflare's docs): 10 ms CPU per request and 50 subrequests per request. Search fans out to several providers and the lyrics chain makes a few calls, so heavy requests may need the paid plan ($5/mo): if you see Cloudflare error 1102 ("exceeded resource limits"), that's why. Local `wrangler` does not enforce these limits, so they are only visible in production.

## Known limits

- **Not verified against live services:** Spotify (login, SDK playback, Premium detection, Development-Mode limits), Jamendo, MusicBrainz, Musixmatch — covered by fixtures/simulated tests only. Safari/Firefox are untested.
- **D1:** no transactions (history writes are three statements; a failure between them can leave history briefly untrimmed), 100 bound parameters per statement. Tables come from `migrations/` (add a new numbered file for every schema change; `apps/api/src/schema.ts` `DDL` must stay identical to `0001_init.sql`, a test enforces it).
- **No password sign-in, no rate limiter:** every account requires a valid Spotify authorization code, so there is nothing to brute-force or mass-create. Expired session rows are not purged yet.
- **Per-isolate memory:** the Spotify access-token cache is per Workers isolate; a lost refresh-token rotation race is handled by re-reading the stored token and retrying once.
- Sessions are bearer tokens in `localStorage` (XSS-readable); use HttpOnly cookies + CSRF if the app grows.
- Spotify playback needs Premium and a user gesture; the player's "track ended" is inferred (the SDK has no such event). iOS Safari may block it.
- The lyrics and artwork belong to their owners; each is shown with its source, and `/report` (or `REPORT_URL`) is the takedown contact — **set it before launch**.



## Discovery (UI modernization, stage 2)
- **Home**: a featured release, Jamendo's weekly chart, new releases, independent artists, genre/mood starting points; signed-in users also get a greeting, recently played and their playlists. Every shelf is real provider data (nothing is invented; a provider without a feature simply shows no shelf).
- **Search**: songs / albums / artists tabs (`/api/search?type=track|album|artist`), top result, recent searches (stored only in this browser, clearable), full keyboard navigation. **Ctrl/Cmd+K** opens a palette from anywhere.
- **Album / artist pages**: shuffle, share (native share sheet or copy link), release date, "More from this artist", albums grid.

## Playback (UI modernization, stage 3)
- **Player bar**: left = artwork, title, artist, like, availability badge; center = shuffle / previous / play-pause / next / repeat and a seek bar; right = lyrics, queue, mute + volume, full-screen player. On phones it condenses to lyrics / play / next with the seek bar below.
- **Full-screen player**: *Lyrics*, *Queue*, *Focus mode* and *Full screen* buttons. The queue replaces the lyrics column; a track without lyrics shows that plainly and fills the space with the queue.
- **Queue**: press **Q** (popover, or the queue view inside the full-screen player). Reorder by dragging or with the move buttons, remove, *Clear up next*, crossfade.
- **Audio visualizer: not built.** Browsers can only analyze audio the server allows (CORS). Jamendo's audio host sends no CORS headers and Spotify's SDK output is not accessible, so a visualizer would only ever work for local files. Doing that alone isn't worth the risk to playback; revisit if a source allows it.

## Your collection (UI modernization, stage 4)
- **Your Library**: filter, sort and switch between grid and list; liked songs, albums and history respond to the same filter.
- **Track menu** (the ⋯ button on every row): play next, add to queue, like, add to playlist, go to artist or album.
- **Playlists**: cover mosaic, length, Play and Shuffle, drag or button reordering, remove, rename, delete.
- **Settings** (profile menu): theme, crossfade, lyric timing reset, clear recent searches, account, shortcuts.
- Not built: playlist cover upload, public/collaborative playlists, unlinking Spotify, clearing server-side play history (the API has no endpoints for them).


## Catalog reliability (Phase 2)
Every provider call goes through `ProviderGuard` (`apps/api/src/reliability.ts`): an 8 s timeout, in-flight de-duplication, a circuit breaker (4 consecutive provider-side failures open it for 30 s, or for a longer `Retry-After`; then one probe), and health bookkeeping exposed on `/api/providers` and in search results. A slow or failing provider is reported as a structured error (`code`, `status`, `retryAfterMs`, `stale`) while the others answer. Saved results may stand in for a failing provider for at most 6 h and are flagged. State is per Worker isolate: best-effort protection, not a global limit.
Recordings are merged only when ISRCs match, or title, version tags (live/remix/acoustic/instrumental/cover/…), primary artist and duration (±3 s) all match. MusicBrainz is used at one request per second, with strict recording matching; Cover Art Archive results are verified (found / missing / invalid / rate-limited / outage) before an image is used. Which providers are allowed, and why, is in [PROVIDER_REPORT.md](PROVIDER_REPORT.md).
Read-only live smoke tests: `npm run test:live` (not part of `npm test`; set `JAMENDO_CLIENT_ID` to include Jamendo).

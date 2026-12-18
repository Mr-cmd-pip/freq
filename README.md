# Freq

Web music streaming: Spotify-style catalog, Apple Music-style synced lyrics. See [ARCHITECTURE.md](ARCHITECTURE.md).

> Status: **Stage 4 of 4 done** — catalog, search, playback, synced lyrics, accounts, library, playlists, Spotify, installable PWA, deploy docs. See *Known limits* at the bottom.

## Run

```bash
npm install
cp .env.example .env          # optional — works with no keys
npm run dev                   # API :8787 + web http://127.0.0.1:5173 (127.0.0.1 so Spotify's redirect URI is allowed)
OFFLINE_DEMO=true npm run dev # demo catalog with synthesized audio, no network
```

Requires Node ≥ 20 (developed on 26). Uses npm workspaces.

## Check

```bash
npm run lint                  # eslint + tsc for web, api, shared
npm test                      # vitest (shared parsers/timeline, api, web clock)
PLAYWRIGHT_BROWSERS_PATH=$PWD/.browsers npx playwright install chromium   # once, installs inside the repo
npm run e2e                   # Playwright against the offline demo catalog; writes e2e/screenshots/ and e2e/perf-report.json
```

## Keys

| Variable | Needed for | Where to get it |
|---|---|---|
| *(none)* | Deezer, iTunes, Audius, MusicBrainz, demo catalog | — |
| `JAMENDO_CLIENT_ID` | Full-length Creative Commons tracks | https://devportal.jamendo.com (free; non-commercial use) |
| `MB_CONTACT` | MusicBrainz User-Agent contact (URL or email) | yours |
| `MUSIXMATCH_API_KEY` | optional lyrics fallback (plain text) | https://developer.musixmatch.com |
| `SESSION_SECRET` | encrypts stored Spotify refresh tokens; set it in production | `openssl rand -hex 32` |
| `SPOTIFY_CLIENT_ID` | Spotify login, library, Web Playback SDK (PKCE — no client secret) | https://developer.spotify.com/dashboard |
| `SPOTIFY_REDIRECT_URI` | must match the dashboard exactly | default `http://127.0.0.1:5173/spotify/callback` |
| `TRUST_PROXY` | `true` behind a reverse proxy, so rate limits see client IPs | — |
| `WEB_ORIGIN` | CORS origins (comma-separated) | default allows `localhost:5173` and `127.0.0.1:5173` |

Secrets live only in `.env` (gitignored) and are read by the API. The browser only calls `/api`.

## Sources & licensing

Freq streams only audio its sources allow: 30 s previews (Deezer, iTunes), Creative Commons full tracks (Jamendo, shown with the CC license), independent tracks via the Audius API. It never scrapes or rips audio from YouTube, Spotify or anyone else. Attribution is on the Credits page and on detail pages.

## Lyrics

`GET /api/lyrics` chain: demo lyrics → DB cache → LRCLIB (exact match, then search within ±3 s of the duration) → Musixmatch (only if keyed and LRCLIB has nothing) → plain text → "no lyrics". Everything is normalized into `{ type: word | line | static, source, syncQuality, lines[{ start, end, agent, isBackground, words[] }] }` by the parsers in `packages/shared` (LRC, Enhanced LRC, TTML). Line-only timing gets estimated word timings (by character weight) and is labelled "word timing estimated". Lyrics are cached per track (7 days; misses 1 day) only to serve playback, always show their source, and link to a report/DMCA page (`REPORT_URL`, or `/report` with `VITE_REPORT_EMAIL`).

Demo tracks cover every format: `mock:1` word-synced TTML (duet, backing vocals, instrumental break), `mock:2` Enhanced LRC, `mock:3` LRC, `mock:4` plain text, `mock:5/6` none. Press **L** to toggle the lyrics panel.

## Accounts, library, Spotify

- **Email accounts:** scrypt-hashed passwords, 30-day bearer sessions (stored hashed server-side, kept in the browser's `localStorage` — a documented tradeoff), rate-limited login/sign-up. Every library query is scoped to the signed-in user; playlist reorders must be an exact permutation of that playlist's items.
- **Library:** liked songs, saved albums, playlists (drag to reorder, or ↑/↓ buttons), recently played (last 50, unique).
- **Spotify (optional):** Authorization Code + PKCE. The browser sends `code` + `code_verifier` to `POST /api/auth/spotify`; the server exchanges it, stores the refresh token encrypted, and hands the browser only a short-lived access token for the Web Playback SDK (`GET /api/spotify/token`). Full playback needs **Premium**; Premium can't be read from `/me` in this API tier, so it's detected when the SDK reports `account_error`.
- **Spotify Development Mode:** only the app owner plus up to 5 allow-listed users can use the API; a 403 is surfaced with that explanation. Not used: recommendations, audio-features, `preview_url`, top-tracks (none exist in this tier). Search is capped at 10 results; Spotify-owned editorial playlists 404 and say so.
- Setup: create a Spotify app, add redirect URI `http://127.0.0.1:5173/spotify/callback`, set `SPOTIFY_CLIENT_ID`, open the app at `http://127.0.0.1:5173` (not `localhost`).

## PWA

Installable (manifest + icons, incl. maskable) with a small service worker (`apps/web/public/sw.js`, production builds only). It caches the **app shell** so the app opens offline with an "offline" banner; it deliberately never caches `/api` (music, lyrics, library are live; Deezer preview URLs expire) and never touches audio. Offline *listening* is not supported. Bump `VERSION` in `sw.js` if you change its caching rules.

## Deploy

Two pieces: the web app (static) and the API (a long-running Node process with a disk). Do the API first.

**1. API on Railway or Render** (Node ≥ 20; the API runs through `tsx`, no compile step)
- Build: `npm ci` · Start: `npm run start -w @freq/api` · Health check: `/api/health` (the host's `PORT` is honoured).
- Attach a **persistent disk/volume** and set `DATABASE_PATH` to a file on it (e.g. `/data/freq.db`). SQLite on an ephemeral disk loses every account on each deploy.
- Env: `TRUST_PROXY=true`, `SESSION_SECRET=<openssl rand -hex 32>`, `WEB_ORIGIN=https://your-web-domain` (only needed if the browser calls the API cross-origin; with the Vercel rewrite below it doesn't), `REPORT_URL` or the web's `VITE_REPORT_EMAIL`, plus any of `JAMENDO_CLIENT_ID`, `MB_CONTACT`, `MUSIXMATCH_API_KEY`, `SPOTIFY_CLIENT_ID`, `SPOTIFY_REDIRECT_URI=https://your-web-domain/spotify/callback`.
- **Run exactly one instance**: the login rate limiter and Spotify token cache are in-memory, and SQLite is single-writer.

**2. Web on Vercel**
- Import the repo (root directory = repo root). `vercel.json` already sets the build (`npm run build -w @freq/web`), output (`apps/web/dist`) and SPA fallback.
- **Edit `vercel.json`**: replace `YOUR-API-HOST.example.com` with your API's host. The rewrite makes `/api` same-origin (no CORS, one origin for the service worker).
- Spotify: in the Spotify dashboard add `https://your-web-domain/spotify/callback` as a Redirect URI.

**3. Smoke-check production**: open the site → search → play a preview → open lyrics → register → like → reload (still liked) → install the app / go offline (shell opens).

## Known limits

- **Not verified against live services:** Spotify (login, SDK playback, Premium detection, Development-Mode limits), Jamendo, Audius playback, MusicBrainz, Musixmatch — covered by fixtures/simulated tests only. Safari/Firefox are untested.
- **Database is SQLite.** The Drizzle schema (`apps/api/src/schema.ts`) is SQLite-specific; moving to Postgres means porting the schema and `db.ts`. Tables are created at boot (`IF NOT EXISTS`); add real migrations before changing the schema in production.
- Sessions are bearer tokens in `localStorage` (XSS-readable); fine for this app, use HttpOnly cookies + CSRF if it grows. Rate limits are per-process.
- Spotify playback needs Premium and a user gesture; the player's "track ended" is inferred (the SDK has no such event). iOS Safari may block it.
- The lyrics, Deezer previews and artwork belong to their owners; each is shown with its source, and `/report` (or `REPORT_URL`) is the takedown contact — **set it before launch**.

# Phase 9 — Production hardening

Review of each area in the brief, what I found, what I changed, and what only you can do. Nothing here changed production configuration, secrets, or the database; the new headers and API behaviour reach production only when this commit is deployed.

| Area | Finding | Action |
|---|---|---|
| Environment variables | Secrets only in `.dev.vars` (gitignored) / Cloudflare secrets; the only public id is the Spotify client id. | New `npm run check:bundle` scans the built web app for every secret value in `.dev.vars`/env and for credential-shaped strings; proven to catch a planted value. Clean on the current build. |
| API authentication | Opaque 32-byte session tokens, only the SHA-256 stored, 30-day expiry; no passwords exist. | Unchanged. Account/auth/config responses are now `Cache-Control: no-store`. |
| Session security | Token lives in `localStorage` (readable by script if XSS ever happened); commented as a known shortcut. | Mitigated by a CSP (below), not eliminated. Moving to an HttpOnly cookie + CSRF token is the real fix; not done (changes the auth model). |
| OAuth | PKCE (no secret), `state` verified client-side, redirect URI must equal the server's configured one, verifier length checked, refresh tokens AES-GCM encrypted in D1. | Reviewed, no change needed. |
| Input validation | Handlers validate fields; bodies were unbounded. | 64 KB body cap on all API writes (declared length or counted while streaming), 413 on excess. |
| Rate limiting | None. | Per-isolate sliding window per IP: auth 20/min, Spotify 120, account 240, search 90, lyrics 90, client errors 10. **Best effort only**: each Worker isolate counts for itself. A real global limit is a Cloudflare dashboard rate-limiting rule, which I did not create. |
| CORS | No CORS headers at all (same-origin API). | Tested: no `Access-Control-Allow-Origin` for a foreign origin, and preflights aren't permitted. |
| Response headers | Only `nosniff` + `Referrer-Policy`. | `_headers` now adds X-Frame-Options DENY, HSTS (1 y, no subdomains/preload), Permissions-Policy (camera, mic, geolocation, payment, usb… denied), COOP same-origin, and an **enforced** CSP with `frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'`. The **full** script/connect policy ships as `Content-Security-Policy-Report-Only` (violations are logged via `/api/csp-report`, origin + directive only). API responses get nosniff/no-referrer. |
| Local data privacy | Listening history, library, lyric memory all device-only (Phases 5–6). | Settings → Privacy: "Erase everything on this device" (signs out first, clears all `freq*` storage and the history database). Storage table already lists what lives where. |
| Dependency vulnerabilities | `npm audit`: 0 vulnerabilities. | None needed. |
| Provider errors | Reliability layer from Phase 2/3 (timeouts, circuit breaker, stale-while-error). | Reviewed; error messages carry host only, never query strings. |
| Cache expiration | Policy-driven TTLs, stale capped at 60 min (tested). | None. |
| Artwork failures | `Art` swaps to a placeholder on image error. | None. |
| PWA updates / offline | Shell is network-first with cached fallback; hashed assets cache-first; old tabs after a deploy reload once on a missing chunk (`RouteError`). | Reviewed, covered by existing pwa tests (3/3 re-run). |
| Logging | `console.error(e)` logged whole error objects. | Now one redacted line (`describeError`): strips `client_id=`, tokens, `Bearer …`, emails. Unit-tested. |
| Monitoring | None. | `/api/health` plus `?deep=1` (database check, no config exposed → 503 if D1 fails). Anonymous crash reports (`/api/client-error`): message, path without query string, build file name, two stack frames; one redacted log line, nothing stored, no cookies/IP/user id, max 5 per page load, ignores network noise, switch in Settings → Privacy. **Default on**; you may prefer default off (one line in `errorReport.ts`). No paid or third-party service. |
| Error boundaries | Route and panel boundaries exist. | Both now feed the crash reporter; recovery buttons unchanged. |

## Verification
- Lint, tsc clean. Unit **303/303** (+10 `apps/api/test/security.test.ts`: redaction, headers, CORS, body caps incl. no Content-Length, deep health, limiter window/IP/recovery, real auth route limited, monitoring endpoints sanitise).
- `e2e/hardening.spec.ts` (6): headers file contents; **the whole app under the full CSP with zero violations** across 8 pages, playback, lyrics and local files; production enforced headers; crash reports (anonymous, path only, once, off switch, noise ignored); erase-everything; API headers/health/CORS/oversize. Chromium full suite 127/127 (production build, rate limits didn't interfere); Firefox and WebKit hardening+shell+pwa 13/13 each; PWA project 3/3.
- Bundle scan clean; hash of the inline theme script in the built `index.html` matches the CSP.

## Not verified / needs you
- **Spotify under the CSP**: the Web Playback SDK can't be exercised here, so the full CSP is Report-Only. After deploy, check Cloudflare logs for `type":"csp"` lines while playing Spotify; if none, change the header name to `Content-Security-Policy` (one edit).
- The headers were verified by serving them in tests; the live Cloudflare Pages response will be checked after deploy.
- HSTS is a one-year commitment for the pages.dev host; a custom domain would need its own review.
- No global rate limit, WAF rules or bot protection (dashboard features).
- No penetration test or fuzzing; the review was by reading the code.
- Production logs weren't inspected for past leaks.
- Not deployed.

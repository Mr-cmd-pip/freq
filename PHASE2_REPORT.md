# Phase 2 report: catalog expansion and provider reliability

Date: 2026-12-19. Nothing here is deployed or pushed. The live site still runs commit `51aece3`.

## Summary
- **Phase 1 closed:** the full suite now also runs against the **production build** on all three engines; two real production-only problems found and fixed (below).
- **Providers verified against official documentation** (read 2026-12-18; details and quotes in `PROVIDER_REPORT.md`). Two providers were **not** implemented because their terms don't support the use (Deezer, iTunes); Audius is built but **off** until you accept its API Terms.
- **Reliability layer** built and tested: timeouts, circuit breaker, in-flight dedupe, health, structured errors, stale-on-error cache, backoff with jitter, partial results.
- **Catalog identity** made version-aware: an original, its live version, a remix, a cover or an instrumental are never merged.
- **MusicBrainz / Cover Art Archive** deepened: validated ids, strict recording match, verified artwork, found/missing/invalid/rate-limited/outage kept apart, negative caching.
- **Search UI** (no redesign): provider status dots, outage/stale/retry messages, honest unplayable results, "Open on <provider>" on every track.

## Phase 1 close-out findings
| Item | Result |
|---|---|
| Production-build e2e | Added `E2E_PROD=1` to run every project against `vite build` output. Chromium, Firefox, WebKit: **88 / 88 each**; PWA project **3 / 3**. (Before the final image-fallback change; after it, `catalog`, `smoke`, `a11y` specs re-ran **15 / 15** on each engine. The full suites were not re-run after that last change.) |
| Vite "module script failed" error | Seen only under the dev server. **0 occurrences** in five full production-build runs, in the lint/build logs, or the PWA run. The dev-server cause is still unproven. |
| WebKit instability | The failures that appeared only in production-build WebKit runs (11 tests) were caused by the **service worker answering fetches itself**, so Playwright's `page.route` mocks never saw them. Not a product bug: non-PWA projects now block service workers; the PWA project keeps them. All 11 pass. |
| **Real production-only bug found** | Closing the full-screen player did not return keyboard focus to the "Expand player" button in the production build (focus fell to `<body>`; I believe the dev server's double-run of effects hid it, which I did not prove). Fixed; test passes on all engines. |
| Search page Lighthouse best-practices 96 | Cause found in the saved report: one Jamendo cover URL returned HTTP 500 (logged as a console error) and a "large JS file has no source map" audit. The 500 is Jamendo's; the UI now falls back to the placeholder instead of a blank box. The source-map audit is left alone: publishing source maps is a choice for you. |
| Deterministic tests | The lane-spacing test used real timers and failed under load (54 ms vs 55 ms); it now uses a frozen clock. |

## Changed files (this phase, by commit)
- `4199bc9` Phase 1 close-out: `playwright.config.ts`, `NowPlaying.tsx`, `e2e/resilience.spec.ts`, `apps/api/test/{http,lyrics}.test.ts`
- `11bf977` Reliability layer: `apps/api/src/{reliability,catalog,db,http,app}.ts`, tests
- `cc7ede8` Catalog identity: `packages/shared/src/{dedupe,types}.ts`, tests
- `c396bc3` MusicBrainz/CAA: `providers/musicbrainz.ts`, `config.ts`, tests
- `04c75cb` Audius + live smoke tests: `providers/audius.ts`, `apps/api/live/`, `vitest.live.config.ts`
- `c0b0596` Search UI: `Search.tsx`, `TrackMenu.tsx`, `ui.tsx`, `Credits.tsx`, `player/store.ts`, `e2e/catalog.spec.ts`
- Docs and the image fallback (this commit set): `PROVIDER_REPORT.md`, `PHASE2_REPORT.md`, `PRODUCT_ROADMAP.md`, `REFINEMENT_REPORT.md`, `README.md`, `.dev.vars.example`, `.env.example`, `ui.tsx`

## Providers
| Provider | State | Playback | Flag |
|---|---|---|---|
| Jamendo | enabled | full | `JAMENDO_CLIENT_ID` |
| Spotify | enabled (signed-in, Premium) | Premium SDK | per-user |
| MusicBrainz | enabled, enrichment only | none | `MB_CONTACT` |
| Cover Art Archive | enabled, artwork fallback only | none | none |
| Audius | built, **disabled** | full | `AUDIUS_ENABLED=true` (needs your acceptance of its API Terms) |
| Deezer | **not implemented** | none | none exists |
| iTunes | **not implemented** | none | none exists |

## What changed in behaviour
- **Failure handling:** each provider call has an 8 s ceiling; 4 consecutive provider-side failures (5xx, 429, network, timeout) open a 30 s circuit (or the `Retry-After`, if longer), then one probe. 404/400 never count. Identical simultaneous calls share one request. Saved results can cover a failing provider for ≤ 6 h and are labelled. A client that disconnects stops waiting without cancelling shared work. Retry backoff is exponential ±25% jitter; `Retry-After` is honoured exactly. State is per Worker isolate.
- **Not done: true upstream request cancellation.** The abort signal stops waiting and the guard times out, but the underlying `fetch` is not aborted (the `Http` lane does not take a signal yet).
- **Duplicates:** same ISRC → merge; otherwise same normalized title, same version tags, same primary artist, duration within 3 s. Different ISRCs never merge. Provenance stays in `alternates`.
- **Ranking:** exact title+artist > exact title > prefix > contains; variants (live/remix/…) after originals unless the query asks for them; playable before metadata-only on ties.
- **MusicBrainz:** validated MBIDs/ISRCs; ISRC lookup uses the real API contract (found live: `release-groups` is an invalid `inc`, and an ISRC can map to a recording with no release, so a strict title/artist/duration search is the fallback); release date prefers the recording's first release date; artwork only from a verified CAA image and labelled.
- **Spotify:** plays are no longer recorded in server history (policy: no usage statistics / stored Spotify content). See the Spotify audit for open decisions.
- **Search UI:** status dot (with text for screen readers) on a provider chip when it is degraded or down; banner says what failed, when to retry, and that other sources are fine, or that saved results are shown; a metadata-only top result has no play button and states why; every track's menu offers "Open on <provider>" (http/https only) and hides queue actions when nothing is playable; broken cover images fall back to the placeholder.

## Test results
| Suite | Result |
|---|---|
| Lint + type-check (web, api, shared) | clean |
| Unit/integration (real local D1) | **213 / 213** (was 124): +89 covering normalization, ISRC dedupe, false-positive merges, original/live/remix/cover/instrumental/karaoke/sped-up, timeouts, 403/429/503, Retry-After, circuit open/half-open/recovery, missing artwork, invalid ids, missing credentials, partial availability, disabled flags, cache expiry/stale, playback capability, ranking, Audius mapping and gating, enrichment never overriding provider data or touching Spotify |
| e2e on the production build | Chromium 88/88, Firefox 88/88, WebKit 88/88, PWA 3/3 |
| Production build | succeeds (existing chunk-size warning only) |
| Axe (WCAG A/AA) on the new search states | no violations |
| Live read-only smoke (`npm run test:live`) | Audius ✓, MusicBrainz ISRC ✓, MusicBrainz match ✓, CAA missing/invalid ✓, CAA real release found ✓, own deployment ✓; **Jamendo skipped** (needs your key in the environment) |

## Live API verification (2026-12-18/19, read-only)
- **Audius:** keyless search returned tracks with `is_stream_gated`/`access` fields; a playable track's stream URL answered HTTP 302 to a creator node. Licences seen: "All rights reserved" is common.
- **MusicBrainz:** `GET /ws/2/isrc/USQX91300809` → one recording, no releases. `inc=releases+release-groups` → HTTP 400. Intermittent HTTP 503 "busy" on plain requests (the live test skips loudly on 503 rather than failing).
- **Cover Art Archive:** Random Access Memories release → found (307); a random valid MBID → missing (404); `not-an-id` → invalid without a request. An earlier guessed release-group id returned 404 because it had no art, not because it was invalid.
- **Deezer / iTunes:** API reference pages unreadable (Deezer, login-gated) or older than 2018 (iTunes). Not used.

## Performance
- Guard overhead: **about 2 µs per guarded call** (5,000-call loop; ceiling asserted at 200 µs). Workers Free allows ~10 ms CPU per request.
- Deployed search latency (this is the **previous** code, which is what is live): warm cache ≈ 0.17-0.25 s, first-time query 0.56-0.84 s, over 6 requests each from this machine. **Latency of the new code on the live site is not measured** because it is not deployed.
- Lighthouse on the live site: see `PRODUCT_ROADMAP.md` (home desktop 100, search mobile 100 on repeat; first passes under machine load were lower).

## Required approvals and credentials
1. **Audius:** read its API Terms (`https://audius.co/documents/ApiTerms.pdf`: arbitration clause; you must give app users its Privacy Policy and API Terms; session-only caching) and say whether you accept them. Then I set `AUDIUS_ENABLED=true`. Also check whether Audius wants an app registration/key for production: **not stated** in anything I could read.
2. **Spotify policy decisions** (see `PROVIDER_REPORT.md`): lyrics shown with Spotify tracks; Jamendo and Spotify tracks in one queue; Spotify ids/metadata stored in your library tables; confirm Spotify artwork is never blurred or tinted. The new policy takes effect 7 January 2027.
3. **Jamendo:** confirm the 30-min metadata cache and ≤ 6 h stale fallback are within "reasonably necessary". Any ads/monetisation needs a Jamendo licence.
4. **MusicBrainz contact:** `MB_CONTACT` currently defaults to the public site URL. Set a contact you prefer if you want one.
5. **Deezer / iTunes:** would need a registered developer account and written confirmation that metadata use is permitted. Not started.

## Remaining limitations
- No upstream fetch cancellation; no cross-isolate circuit state; the stale window and timeouts are fixed constants.
- Genres from MusicBrainz are CC BY-NC-SA and are not used.
- Dedupe is conservative: a re-release with a different ISRC stays a separate result.
- Titles in other languages/scripts normalize poorly (Latin accent folding only).
- Jamendo smoke test and a live check of the *new* code are pending your key and an approved deploy.
- Real Spotify behaviour, notched iPhones, screen readers and real devices remain unverified.

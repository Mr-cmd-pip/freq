# Phase 3: Immersive Lyrics Experience: report

Built and verified locally on commits after `bf498c9`. Phase 4 (Studio) not started.

## What changed
- **Stage 1 compliance.** One policy table (`packages/shared/src/policy.ts`). Spotify: lyrics off (server answers `restricted`, client never asks), artwork effects off (neutral palette, image never read), results in a separate section, queues single-class, no crossfade, never cached, saved rows are ids only with batched hydration. Jamendo cache durations configurable (`CACHE_TTL_MIN_JAMENDO`, `CACHE_STALE_MIN_JAMENDO`), 30/30 min, stale capped at 60 by test. `SPOTIFY_CONTENT=false` kill switch keeps sign-in. Audius off (test asserts `wrangler.toml`). Details: `PROVIDER_REPORT.md`.
- **Stage 2.** Deployed bundle verified (fresh build of `bf498c9` = live `index-C-Otp_vM.js`). Live Playwright check found a real Phase 2 defect: a failed lazy overlay chunk showed the router's default "Hey developer" screen. Fixed (`PanelBoundary`) with an e2e. Ref-counted upstream cancellation: guard, Http, wrapStale and Jamendo/Audius/Spotify searches take an AbortSignal; the last consumer leaving or a timeout aborts the fetch; an abort never opens the circuit or serves stale.
- **Stage 3.** `/experience` (guest, no API calls), Home entry, synthetic CC0 fixtures labelled as such (`apps/web/public/experience/ATTRIBUTION.md`).
- **Stages 5, 8, 9.** Engine audit (see `IMMERSIVE_LYRICS.md`): already had LRC/ELRC/TTML, binary search, word interpolation, gaps, duets, backing vocals, offsets, click-to-seek. Added missing-lyrics states with actions, appearance panel with five presets, auto-scroll modes, calm motion, alignment.
- **Stage 10.** The lyric clock loop used to run every frame while paused; it now idles 1.5 s after movement stops (measured: 0 ticks paused vs 106 before) and wakes on seek/play/re-layout. Decorative animation pauses when nothing plays.

## Verification (production build, `E2E_PROD=1`, serial)
| Check | Result |
|---|---|
| Lint / types | clean |
| Unit + integration | 249 / 249 (was 213) |
| Playwright Chromium | 102 / 102 |
| Playwright Firefox | 101 passed, 1 skipped (Chromium-only perf spec) |
| Playwright WebKit | 101 passed, 1 skipped |
| PWA project | 3 / 3 |
Earlier runs of the same suites failed on 2 copy changes, an unknown-provider-id crash and a manual-scroll resume bug that my loop change introduced; all fixed and the full suites rerun green.

### Performance (headless Chromium, software compositing, demo TTML, immersive full screen, 6 s each)
| CPU throttle | fps | frame p95 | frames >25 ms | our JS/frame p95 | long tasks |
|---|---|---|---|---|---|
| throttle1x | 58.7 | 16.8 ms | 7 / 353 | 0.4 ms | 0 |
| throttle4x | 58.7 | 16.8 ms | 8 / 353 | 1.4 ms | 0 |
| throttle6x | 58.2 | 16.8 ms | 11 / 350 | 2.1 ms | 0 |

Frame intervals are quantised to 16.7/33.3 ms by the headless compositor, so "dropped" counts show scheduling, not our JS cost, which stays under 3 ms p95 even at 6× throttle. **No 60 fps claim is made**: nothing here ran on a real device. Raw: `docs/perf-immersive.json`.

## Not verified / not done
- **Shared-layout artwork morph (Stage 4)** not built. Existing transitions kept; audio continuity through them is tested.
- **Contrast-aware ambient foregrounds, texture, palette caching (Stage 7)**: not added; existing colour field kept and policy-gated.
- Accessibility: existing axe specs pass (they ran in all three engines); I did not add axe runs for `/experience` or the appearance dialog beyond keyboard/focus assertions.
- Live smoke of Jamendo with a key, and live behaviour of Spotify hydration, were not run (no Spotify account; hydration is unit-tested with fakes only). Production cancellation on client disconnect is unit-tested, not observed on Cloudflare.
- The Spotify scrub of old D1 rows was **not run** against production (irreversible; needs your decision). No user-facing delete-account/disconnect-and-erase path exists.
- Before/after screenshots: only genuinely working states captured (`docs/screenshots/phase3/`: desktop experience, appearance panel, mobile full-screen). No separate focus-mode or missing-lyrics shots.

## Files
New: `packages/shared/src/policy.ts`, `apps/api/src/spotifyRows.ts`, `apps/web/src/lyrics/{appearance.ts,AppearancePanel.tsx,LyricsStatus.tsx}`, `apps/web/src/experience/fixture.ts`, `apps/web/src/pages/Experience.tsx`, `apps/web/src/components/PanelBoundary.tsx`, `scripts/gen-experience.ts`, `apps/web/public/experience/*`, `e2e/{experience,immersive,perf}.spec.ts`, `IMMERSIVE_LYRICS.md`. Changed: catalog/config/reliability/http/providers, lyrics service and hook, player store and clock loop, Search, art-effect call sites, docs.

## Deployment (done on the user's instruction)
Pushed `7cfd3cf` to GitHub `main` and deployed to Cloudflare Pages (`be71e521`). Live checks after deploy: `/api/providers` ok; `/experience` 200 and fixture WAV served; `/api/lyrics` for a Spotify id returns the `restricted` result; search returns 25 Jamendo items with no errors; a blocked player chunk now shows the "Reload Freq" alert instead of the router error screen. Not checked live: Spotify sign-in flows (no account here). `SPOTIFY_CONTENT` is unset, so Spotify behaves as before apart from the new restrictions.

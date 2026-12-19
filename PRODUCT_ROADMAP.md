# Freq product roadmap and verification log

Concept references (kept local, gitignored): `docs/concepts/` (Immersive, Studio, Insights, Local).

| Phase | Status | Notes |
|---|---|---|
| 1 Production baseline | **Done** (closed in Phase 2: production-build suites 88/88 on three engines) | Baseline suites, flake root-causes, error boundary, Lighthouse |
| 2 Catalog and providers | **Done and deployed** (`bf498c9`). See `PHASE2_REPORT.md` / `PROVIDER_REPORT.md` | Live check in Phase 3 found one defect (failed overlay chunk showed the router's default error screen); fixed in Phase 3 |
| 3 Freq Immersive | **Done and deployed.** See `PHASE3_REPORT.md`, `IMMERSIVE_LYRICS.md` | Spotify compliance changes, `/experience`, appearance panel, missing-lyrics states, loop idling. Not built: shared-layout artwork morph |
| 4 Freq Studio | **Done and deployed.** See `STUDIO.md` | `/studio`: import, tap-sync, word edit, undo/redo, validation, preview, export; 261 unit tests, 3 e2e on Chromium/Firefox/WebKit |
| 5 Freq Local and guest | **Done and deployed** (`6568420`). See `PHASE5_REPORT.md` | Device-stored guest library, embedded tags/cover, remembered lyric files, M3U8/JSON import+export, guest export/delete, reviewable guest→account move, "where data lives" table. 276 unit tests |
| 6 Freq Insights | **Done and deployed** (`3409b0b`). See `PHASE6_REPORT.md` | Device-only IndexedDB event store, shared counting rules, `/insights` dashboard, export/clear/pause. 287 unit tests |
| 7 Quality of life | **Done and deployed** (`eb525cc`). See `PHASE7_REPORT.md` | Sidebar auto-collapse, pinned playlists, sleep timer, queue save-as-playlist, output device picker, Try again/online retry. Visualization deliberately skipped |
| 8 Freq Replay | **Done and deployed** (`f32a653`). See `PHASE8_REPORT.md` | `/replay`: month/year recaps from real on-device history, chapter viewer, true-only milestones, sample preview clearly labelled, share-image controls. 293 unit tests |
| 9 Production hardening | **Done and deployed** (`70ba604`). See `PHASE9_REPORT.md` | Live headers verified after deploy |
| 10 Public launch | **Built and verified locally (not pushed/deployed).** See `PHASE10_REPORT.md` | Welcome, About, Help/FAQ/limits, Privacy, Terms (not lawyer-reviewed), Feedback, Changelog, OG previews, account export/delete. 304 unit tests |

## Phase 1 log
- Deployed bundle `index-DiR1h4U5.js` vs a fresh local build: **correction (Phase 3):** Vite file names are content hashes, so a different name means different code; this line previously said "only naming" and that was wrong. Phase 3 re-checked properly: a fresh build of `bf498c9` produced `index-C-Otp_vM.js`, the same name the live HTML references.
- Lint, type-check: clean. Unit/integration: 124 / 124. Build: succeeds.
- Playwright (full, serial): Chromium + PWA 85 / 85; Firefox 82 / 82; WebKit 80 / 82 (two failures, below).
- WebKit `library.spec.ts:16` failed intermittently. **Root cause found:** my own earlier change added a signed-in "Recently played" section to the sidebar, so the test's locator for the Library page's "Recently played" matched two elements (strict-mode violation) whenever the sidebar had loaded. The locator is now scoped to `#main`. After the fix: 20 of 21 repeated WebKit runs passed, Chromium 4/4, Firefox 4/4. The one failure was a `[vite] Importing a module script failed` from the dev server (Vite re-optimizing dependencies during the run); I could not reproduce it again, it does not exist in the production build, and I have not proven that explanation.
- WebKit `shell.spec.ts:56` (light-theme axe on every screen) timed out only in the full run under heavy machine load (load average 36) and passed 2/2 alone.
- Fixed at the root: the reduced-motion lyrics test depended on a fixed 150 ms wait. The real defect was that line offsets were measured once and went stale when fonts arrived or text re-wrapped, so the active line could be off-centre. The lyric list is now re-measured on resize and when fonts finish loading, and the test samples the scroll path per frame instead of sleeping. 3 / 3 on Chromium, Firefox, WebKit.
- Test fixes that were real test bugs, not hidden retries: the card focus test relied on Chromium treating programmatic focus as keyboard focus (now Tab-driven, skipped on WebKit where buttons are not Tab stops by default).
- New: route error boundary. A page file that fails to load (typically an old tab after a deploy) reloads once automatically, then shows a clear message with Try again / Go home. Covered by `e2e/resilience.spec.ts`.

## Lighthouse (live site, 2026-12-18, headless Chrome on a busy laptop)
First pass was taken while the machine was loaded; the repeats ran at load ~8.
| Page | Form factor | First pass (perf / a11y / best-practices / SEO) | Repeats (perf) |
|---|---|---|---|
| Home | desktop | 82 / 100 / 100 / 92 (TBT 400 ms) | 100, 100 |
| Home | mobile | 85 / 100 / 100 / 92 (LCP 3.5 s) | not repeated |
| Search `?q=lofi` | desktop | 100 / 100 / 96 / 92 | not repeated |
| Search `?q=lofi` | mobile | 71 / 100 / 96 / 92 (TBT 1,460 ms) | 100, 100 |
The low first-pass numbers did not reproduce, so I attribute them to machine load, not to a regression; that is an inference, not a proof. Best-practices 96 on search was not investigated. Reports: `docs/lighthouse/r2/`.

## Screenshots reviewed
Search (top result card, filter chips, single-line rows) and the sidebar "Played on this device" list both look right. One thing to note: the search chips offer "Freq demo catalog" only because the offline demo build was screenshotted.

## Phase 1 close-out (added in Phase 2)
- Production-build e2e (`E2E_PROD=1`): Chromium, Firefox, WebKit 88/88 each; PWA 3/3. The dev-server "module script failed" error did not occur in any production run.
- The 11 production-only WebKit failures were the service worker bypassing Playwright route mocks (test artifact; non-PWA projects now block service workers).
- Real bug found and fixed: focus did not return to the expand button when the full player closed (production build only).
- The WebKit library test's earlier flake was my own ambiguous locator (fixed in Phase 1); the lyrics reduced-motion flake was real stale line geometry (fixed in Phase 1).
- Lighthouse best-practices 96 on search: one Jamendo cover returning HTTP 500 plus a missing-source-map audit.

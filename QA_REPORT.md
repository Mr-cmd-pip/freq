# QA report: UI/UX modernization (stage 6)

Everything here was run on this machine; "not verified" lists what was not.

## Automated results (final state, local commit after this stage)
| Check | Result |
|---|---|
| Lint + type-check (`npm run lint`) | clean |
| Unit/API tests (Vitest, real local D1) | 124 / 124 |
| e2e, Chromium (`app` project, serial) + PWA project | 78 / 78 on the run before the final idle-preload fix; after it, the 3 PWA tests were rerun and pass (the offline test had failed once route splitting landed, because lazy chunks were not yet cached) |
| e2e, Firefox | 74 / 75 in the final full run; the one failure (lyrics "reduced motion" scroll-position check, 83 px vs a 60 px tolerance) passed 3 / 3 when repeated alone, so it looks timing-sensitive under load, not a confirmed bug. 75 / 75 in the earlier run. (The 3 PWA tests run on Chromium only) |
| e2e, WebKit | 75 / 75 in the final full run; two tests were intermittent before the fixes, see "Cross-browser findings" |
| axe (WCAG 2.0/2.1 A + AA) | no violations on every screen the e2e suite visits, dark and light: home, search, palette, album/artist/playlist, library, settings, track menu, bottom sheet, queue, full-screen player (cover, lyrics, queue, no-lyrics), login |
| Overflow checks | none at 320, 360, 390, 768, 1024, 1280 and short landscape (844×390) |

## Lighthouse (live site, stage 5 build, `lighthouse` CLI with installed Chrome, default mobile preset unless noted)
| Page | Performance | Accessibility | Best practices | SEO | LCP | TBT | CLS |
|---|---|---|---|---|---|---|---|
| Home, mobile | 78 | 100 | 100 | 92 | 3.1 s | 470 ms | 0 |
| Home, desktop | 73 | 100 | 100 | 92 | 4.3 s | 0 ms | 0.001 |
| Search, mobile | 64 | 100 | 100 | 92 | 5.9 s | 20 ms | 0 |
| Credits, mobile | 98 | 100 | 100 | 91 | 2.3 s | 0 ms | 0 |

**Target was ≥ 90 where feasible. Performance is below it on the three catalog pages.** The reasons, from the reports:
- LCP is a cover image. Each Jamendo cover (`usercontent.jamendo.com`, resized on request) took about 4.5 to 5 s with ~20 in parallel, and every one was requested at `width=300` even for 44 px thumbnails. That server is third-party and outside our control.
- The page waits on `/api/home` or `/api/search` (0.9 to 1.7 s) before it knows which images to fetch.
- Home mobile also pays for a single 213 KB (gzip) JavaScript bundle (TBT 470 ms).

Changes made in this stage in response (**not yet deployed, so not re-measured**):
- Route-level code splitting and lazy full-screen player/lyrics code: main bundle 213 KB → 183 KB gzip (`vite build`). Remaining chunks are prefetched in idle time and cached by the service worker, so offline deep links still work (covered by the PWA test).
- Covers are requested at ~2× their displayed size (a 44 px thumbnail asks for `width=100`: 3.5 KB instead of 21.7 KB, checked with `curl`).

**After deploying these changes (deployment `d2260c3d`, same method, one run each; Lighthouse varies run to run):**

| Page | Performance (before → after) | LCP | TBT |
|---|---|---|---|
| Home, desktop | 73 → 100 | 4.3 s → 0.6 s | 0 ms |
| Home, mobile | 78 → 85 | 3.1 s → 3.4 s | 470 ms → 20 ms |
| Search, mobile | 64 → 90 | 5.9 s → 3.4 s | 20 ms → 30 ms |

Accessibility stays 100, best practices 100, SEO 92. Home on mobile is still under the 90 target (LCP 3.4 s, limited by Jamendo's image server and the API round trip). Reports: `docs/lighthouse/after/`. Accessibility 100 and best-practices 100 on every page measured.

## Cross-browser findings
- **Safari/WebKit pointer events:** WebKit fires `pointermove` at a resting cursor when content scrolls underneath it (the lyrics do). That kept the focus-mode "idle" timer from ever firing. Fixed in `useIdle` by ignoring moves with unchanged coordinates. This is a real user-facing bug, found by the WebKit run.
- **Full-screen race:** leaving focus mode before the browser answered `requestFullscreen()` could leave the page in full screen. Fixed (exit immediately if focus mode is already off).
- **Tab order in Safari:** Safari skips buttons when tabbing by default, so the full-screen player's focus-trap assertion is skipped on WebKit; there is nothing to trap there. This is browser behavior, not an app defect.
- **Test harness limits:** clipboard permissions can't be granted in Firefox/WebKit via Playwright, so the "copied link" read-back is checked on Chromium only. The WebKit frame-time guard is 4 ms instead of 2 ms (coarser timers). Drag-and-drop and the Esc sequence needed small waits on WebKit.

## Not verified
- **Audio of real Jamendo MP3s** (Playwright's Chromium cannot decode MP3). Playback correctness with real streams still needs a manual check in Chrome/Safari.
- **Live Spotify** playback, likes and playlists in production.
- **Safe-area insets** on a real notched iPhone (CSS only; the test browsers have no notch).
- **Real devices:** everything above is desktop browser engines with emulated viewports; no physical phone or tablet.
- **Screen readers** (VoiceOver/NVDA): only automated axe checks and ARIA role/keyboard assertions ran.
- **Audio visualizer:** intentionally not built (Jamendo/Spotify audio can't be analyzed in the browser, see README).
- Report/DMCA contact: set via the gitignored `apps/web/.env.production.local` (`VITE_REPORT_EMAIL`) and live as of deployment `d2260c3d` (checked that the live Report code contains it, not the rendered page).

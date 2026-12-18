# Refinement round 1: audit, changes, verification

Scope: the six issues from the live-site review, in priority order. Not a redesign; tokens, wordmark, logo and dark-first identity are unchanged.

## Audit (confirmed on https://freq-2h2.pages.dev/ at 1440×900 before changing anything)
| Issue | Confirmed? | Evidence |
|---|---|---|
| Lyrics panel squeezes the page, titles truncated (critical) | Yes | With the panel open `#main` is 744 px wide but the chart stayed two columns; titles such as "Love Recycle", "James Russ…", "Lofi Chillout…" were cut off (8 truncated rows measured). The two-column rule keyed off the *window*, not the page width. |
| Featured banner empty | Yes | 1128×250 flat surface, text hugging the left, ~60% empty. |
| Guest sidebar unused space | Yes | About 600 px between navigation and the bottom links. |
| Repeated search metadata | Yes | Artist appeared in the subtitle *and* a right-hand column, plus an "Album" link; the album repeated the title for singles ("Dernier Combat · Dernier Combat"). |
| Plain sign-in page | Yes | Heading, one button, one paragraph. |
| Queue artwork missing | **No** (already fixed in stage 3) | The queue shows cover art; unchanged. |
| Limited catalog / releases dominated by one artist / few synced lyrics | Not addressed in this round | Provider and lyrics-source work; see "Not done". |

Before screenshots: `docs/screenshots/refine-before/`. After: `docs/screenshots/refine-after/`.

## Changes
- **Container-aware layout:** `#main` reports its real width (`data-main` = `s` < 640, `m` < 960, `l` ≥ 960, via `ResizeObserver`) and Tailwind variants `main-md` / `main-lg` use it. The Home chart is two columns only at `main-lg`; opening the lyrics panel on a 1440 window makes it one column, and a 1920 window keeps two. Genre tiles follow the same rule; album grids use `auto-fill`. Titles also get a tooltip.
- **Resizable lyrics panel:** drag the left edge or focus it and use ← → (Home resets). 320 to 640 px, remembered in `freq.lyrics.width`.
- **Featured banner:** background derived from the cover (mixed into the dark base so text keeps contrast), a blurred copy of the cover fills the right side, larger cover and title, Play / View album / Save album. Always dark.
- **Search:** rows show title, then "Artist · Album" once; no artist column or "Album" link (both are in the ⋯ menu); album hidden when it only repeats the title. Top result is full width with a cover-derived wash and a play affordance. Album and artist grids use `auto-fill`.
- **Sidebar:** a "Recently played" list (signed-in: server history; guests: "Played on this device", stored only in this browser, clearable in Settings). Hidden when empty, so no filler.
- **Sign-in:** brand panel with the logo, tagline and three accurate benefits, a clear distinction between the Freq library (any Spotify account) and Spotify-track playback (Premium), and a "Continue as a guest" path.
- **Expanded player:** the volume control now also shows beside the controls in the lyrics/queue layout.

## Not done in this round (and why)
- **Catalog coverage, mainstream tracks, release diversity, provider filters:** needs provider work. Jamendo (Creative Commons) is the only keyless full-length source; adding more metadata providers needs your approval for keys and terms. Not started.
- **More synced lyrics / signature demo with licensed audio:** the existing demo catalog and its word-synced lyrics are the only licensed material in the repo; a new original track and lyrics would need to be produced and licensed.
- **Audio visualizer:** still blocked by CORS on Jamendo and Spotify audio (see README); would work only for local files.
- **Auto-collapsing the sidebar at narrow widths, pinned collections, playlist import/export, sleep timer:** not started.

## Verification (this round, local)
- Lint and type-check: clean. Unit/API tests: 124 / 124.
- e2e Chromium + PWA: 85 / 85. Firefox: 80 / 82 in the full run; the two failures were the discovery focus test (a test that relied on Chromium's focus-visible rules; fixed and rerun, 6 / 6) and the known timing-sensitive lyrics reduced-motion check (passes when repeated alone). WebKit: 80 / 82 in the full run; the discovery test (Safari does not Tab to buttons; assertion skipped there) and the drag-and-drop test, which timed out once and passed 3 / 3 when repeated. The full suites were not rerun after those two test-only edits; the discovery spec was rerun on all three engines.
- axe (WCAG A/AA): no violations on the featured banner (dark) and sign-in (dark and light); the rest of the screens are covered by the earlier suites, which still pass.
- New tests: `e2e/refine.spec.ts` (reflow with the panel at 1440 and 1920, keyboard and pointer resize with persistence and limits, banner colors change with the cover, single metadata in search rows, device history and clearing, sign-in).
- Screenshots looked at: home with lyrics open (after), sign-in (after).

## Not verified
- Lighthouse after this round (needs a deploy; no deploy has been done).
- Real devices, screen readers, real Jamendo audio.
- The search "after" screenshot and the sidebar/guest views on a real Jamendo catalog (tests use the demo catalog).

## Update (2026-12-19)
Round 1 was deployed as `b26ec9d3` and pushed as `51aece3`. Later verification found two corrections to the numbers above: the Firefox full run was 82/82, and the WebKit full run's two failures were a locator made ambiguous by this round's own sidebar section and a load-induced timeout, not unexplained flakiness. See `PRODUCT_ROADMAP.md` (Phase 1) and `PHASE2_REPORT.md`.

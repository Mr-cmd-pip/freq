# Phase 8 — Freq Replay

Route `/replay` (sidebar: Replay; linked from Insights). Monthly and yearly recaps built **only** from the on-device listening events of Phase 6 (reliable counting rules, unit-tested). Nothing is uploaded; the share image is drawn in the browser and saved locally.

## Structure (borrowed from Lore's architecture, not its code)
Lore keeps a pure recap model, derives slides from it, and renders viewer and exports through one shared look. Replay does the same: `packages/shared/src/replay.ts` (pure model, chapters, milestones, tests) → `pages/Replay.tsx` (chapter viewer) and `replay/card.ts` (canvas share image), both using one identity file `replay/identity.ts`. I read Lore's `docs/EXPORT.md` and file layout only; nothing was copied.

## Chapters (only those the data supports)
Intro · Listening minutes (with the real hour-of-day ribbon) · Top artists · Top tracks · Genres (needs ≥ 3 genre-tagged plays) · Habits (time-of-day band, busiest weekday, longest streak, finished-to-the-end share) · Milestones (only if at least one is literally true) · Outro. Animated entrances respect reduced-motion; keyboard (← →), buttons and chapter dots all navigate.

## Honesty rules
- A recap needs 10 counted plays in the period; otherwise the page says how many it has and builds nothing.
- Milestones are computed, never decorative: hour thresholds (10…1000 h) crossed in the period, play-count thresholds, a day streak ≥ 3, a track played ≥ 3 times, new artists (only when there was earlier history), listening to the end ≥ 80 %.
- Sample data (a deterministic fixture, provider `sample`) is available only as an opt-in preview, shown with a persistent "SAMPLE DATA, NOT YOUR LISTENING" note, and stamped on any image made from it ("SAMPLE DATA", footer, `-sample.png` file name).

## Visual identity
"Scope": an oscilloscope screen. Ink ground, a thin graticule, one phosphor green, very large numerals in the app's display face, and a waveform ribbon that is the listener's actual listening by hour. Deliberately not Spotify Wrapped's saturated multi-colour collage.

## Sharing controls
Share image panel: tick what appears (minutes and plays, top artists, top tracks, genres, listening habit, first milestone), choose Story 9:16 or Square 1:1, see a live preview of exactly what will be drawn, then download a PNG. Names that come from the listener's own local files are excluded unless explicitly ticked. The image never contains a name, account, or URL.

## Verification
- Lint, tsc clean. Unit 293/293 (+6 in `replay.test.ts`: period bounds, thin history refused, period-only totals, true-only milestones, chapter gating, sample data).
- `e2e/replay.spec.ts` (4): thin history and sample labelling; chapters through button + keyboard in the exact expected order incl. axe; share options verified by spying on every text the canvas draws (unticked items absent, local names absent unless allowed, PNG signature and file name, square size); sample stamp. Chromium full suite 121/121 (production build); Firefox and WebKit replay + shell + a11y 15/15 each.
- Screenshots inspected: `replay-minutes.png`, `replay-share.png`. Not opened: `replay-sample-intro.png`.

## Not verified / limits
- The downloaded PNG's pixels were not compared to the preview (same function draws both; the test checks the text drawn and that a valid PNG downloads).
- Share image layout is plain: on 9:16 the lower third is empty with few sections; text is truncated with an ellipsis rather than wrapped.
- Yearly recaps and long histories were only tested through unit tests and the sample fixture (a month).
- No native share sheet / copy-to-clipboard; download only.
- Video/PDF export (Lore has them) not built.
- Not deployed.

# Phase 6 — Freq Insights

Route `/insights` (sidebar: Insights). Listening statistics counted and stored **on the listener's device only** (IndexedDB `freq-insights`); no server, no D1, no account link. Signed-in and guest listeners are treated the same.

## Rules (packages/shared/src/insights.ts, unit-tested)
- Time = wall-clock time spent *playing*; pauses and seeking don't add up; capped at the track length.
- < 5 s: not recorded (accidental tap / queue scrub). 5 s up to `min(30 s, half the track)`: a **skip** (counted as a skip, not as listening time). At or above that: a **play**. ≥ 90 % of the track: "finished".
- Never recorded: Spotify (developer terms bar usage statistics from its content), the synthetic Experience demo, and clips of 31 s or less (previews). Local files of any length count.
- Listens end on: next track, natural end, page hide, or idle; the listen in progress is included in the page's numbers without being stored twice.

## What the page shows
Total listening time, tracks played, distinct tracks, skips; favorite artists (every credited artist), most-played tracks and albums; listening by hour, weekday and day; genres; last 8 weeks and last 6 months (empty periods are real zeros). Ranges: 7 d / 30 d / 90 d / 1 y / all time.

## No fabrication
- Totals appear as soon as there is one play. Rankings and patterns need 5 plays in the chosen range; below that the section says how many more plays it needs.
- Genres use only tags the source supplies (Jamendo `musicinfo`, verified live: e.g. `['pop','rock','electronic']`). The page states "Based on X of Y plays"; untagged plays are left out, never guessed. `Track.genres` is new and optional.
- A weekly/monthly "top artist" needs 3+ plays in that period.
- Empty history shows an empty state and no numbers.

## Controls
Pause recording (checkbox), Export JSON, Export CSV, Clear history (confirm), all on the page. The rules and where data lives are printed on the page.

## Verification
- Lint, tsc clean. Unit 287/287 (+14 in `insights.test.ts`: classification boundaries, short tracks, previews/Spotify/demo, caps, ranking, hour/weekday/day buckets, thin-history gating, zero buckets, CSV escaping).
- E2E `e2e/insights.spec.ts` (3 tests): empty state + axe; seeded history thin → rich, range switching, genre coverage line, CSV/JSON export, clear, axe; real playback of generated WAVs (9 s listen recorded, 1.5 s skip ignored, 6 s paused adds nothing, recording switched off records nothing). Chromium full suite 112/112 (production build); Insights + shell + a11y specs 14/14 on Firefox and WebKit; PWA 3/3. Not re-run: the complete Firefox and WebKit suites.
- Screenshot inspected: `docs/screenshots/phase6/insights.png` (top half; the hour/weekday charts and tables below the fold were checked by axe and assertions, not by eye).

## Not verified / limits
- Real hours of listening: accuracy of wall-clock timing across long sessions, background tabs and crossfade was only exercised with short generated tracks.
- Very large histories (store trims the oldest 5 % beyond 100,000 events; untested at that size).
- Multiple tabs playing at once each record their own listens.
- The page doesn't live-update while a track plays; it reflects the moment it was opened.
- Existing history (before this release) can't be backfilled; counting starts at first use.
- Genres only for Jamendo tracks searched after deploy (cached older results lack them for up to 30 min); album-page tracks don't carry genres.
- Not deployed.

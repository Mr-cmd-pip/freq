# Phase 7 — Quality of life

Selected, with playback stability first. Nothing here touches the decode/stream path except where noted.

## Built
| Item | What it does |
|---|---|
| Sidebar auto-collapse | Under 1100 px wide the sidebar becomes icons by itself. The saved preference is not overwritten; expanding at that width is temporary. It returns to the saved state when there is room (`shellStore.ts`). |
| Pinned collections | Pin/unpin a playlist from its page; pinned playlists sort to the top of the sidebar with a pin mark. Stored on this device (`freq.pinned`). Playlists only. |
| Sleep timer | 15/30/45/60 min or end of track, in the queue panel and Settings. Timed stop fades out over 8 s then pauses, without changing the saved volume; if the listener takes over mid-fade, volume is restored. End-of-track stops instead of advancing and disarms itself. Per tab, not persisted. |
| Shortcut reference | Already present (`?` dialog and Settings list); kept. |
| Queue management | Reorder, move up/down, remove, clear up next already existed. Added **Save as playlist** (works for guests; Spotify and local tracks are left out and the message says so). |
| Persistent layout preferences | Already persisted: sidebar, playlist section, lyrics panel width, library view, theme, lyrics appearance. Added pinned items. |
| Audio device controls | Settings → Audio output: choose the output where the browser supports `setSinkId` (Chromium); saved and restored; a vanished device falls back to default. Not available in Firefox/Safari (the page says so). Spotify's own player always uses the system default (stated). |
| Error recovery | Failed starts now show **Try again** (they previously paused silently with a message); the player also retries automatically when the browser comes back online after a stream error. |
| Account and guest settings | Settings has the storage table and account section from Phase 5, plus the new items above. |

## Deliberately not built
- **Audio visualization.** Genuine analysis needs `createMediaElementSource`, which permanently routes the element's sound through a Web Audio graph (a suspended context means silence) and only works for same-origin local files. With "playback stability first" I didn't take that risk for a decorative feature, and I won't ship a fake animated spectrum.

## Verification
- Lint, tsc clean; unit 287/287 (no new unit tests; the new logic is UI/timing and is covered by e2e).
- `e2e/qol.spec.ts` (5 tests): auto-collapse and preference untouched, end-of-track stop, timed stop with fade (volume pref intact), pin ordering across reload + screenshot inspected, Try again after two injected stream failures. Chromium full suite 117/117 (production build). Firefox 22/22 across qol/shell/a11y/playback. WebKit 21 pass + 1 skipped (Playwright cannot inject media failures in WebKit, so Try again is **not verified on WebKit**).

## Not verified
- Audio output switching with real devices (headless browsers have none); only the unsupported/default paths render. The `setSinkId` calls themselves are unexercised.
- The `online` auto-retry (event not simulated); the manual Try again path is tested.
- Fade/stop behaviour with Spotify playback and with crossfade enabled at the moment the timer fires.
- Sleep timer through a long real countdown (tested with a 6 s timer).
- Full Firefox/WebKit suites and PWA were not re-run; no axe run on the sleep timer popover.
- Not deployed.

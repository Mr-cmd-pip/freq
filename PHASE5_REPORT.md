# Phase 5 — Freq Local and Guest Experience

## What changed
| Brief item | Result |
|---|---|
| Guest liked songs, playlists, saved albums | `apps/web/src/guest/store.ts`: localStorage (`freq.guest.v1`), same shapes as the account API. `api.ts` routes library calls to the account when signed in and to the device when not. Library, like buttons, playlist picker, track menu and sidebar now work signed out. |
| Recently played | Guest history (50, deduped) in the same store. The old "Played on this device" list remains for Spotify/local plays that aren't kept. |
| Local music importing | Unchanged flow (`/local`), still never uploaded. |
| Embedded metadata + artwork | `local/store.ts` reads title/artist/album/cover with `music-metadata` (lazy chunk, 6 s cap, falls back to the file name). |
| Local lyric associations | `local/associations.ts`: attached `.lrc/.ttml/.txt` text kept on-device, keyed by audio name+size+modified time, capped (200 entries / 1.5 MB). Lyrics embedded in tags are used when there is no file. |
| Persistent playback preferences | Volume, shuffle, repeat, crossfade (`freq-player`), theme, lyric appearance and per-track timing were already persisted; verified, listed in Settings. Queue/position are deliberately not restored. |
| Playlist import/export | `packages/shared/src/playlistIO.ts`: M3U/M3U8 (EXTINF + `#FREQ-ID`), structured JSON; import matches by id, else title+artist search (playable sources only). Export buttons on the playlist page; import on Your Library. |
| Guest data export/delete | Library → "Your data": export JSON, delete everything on device, forget remembered lyric files. |
| What is stored where | Settings → "Where your data lives" table; the Library panel states it for the current mode. |
| Guest → account migration | `GuestMigration` dialog after sign-in: every item listed and tickable, items the account already has are unticked and flagged, only ticked items are copied then removed from the device, failures stay on the device. Playlists are never merged (same-name ones are added separately and flagged). |
| Auth | No auth changes. Spotify PKCE only (+ demo sign-in on offline-demo builds). |

## Deliberate limits
- Spotify tracks and local files are never written to guest storage, exports or imports (Spotify terms; local files aren't ours to describe).
- Browsers can't retain file handles: local audio must be re-added each visit.
- Guest data lives in one browser's localStorage (~4 MB cap, readable error when full). Clearing site data deletes it; the UI says so and offers export.
- Guest data is not synced between devices.
- A guest JSON export can't be re-imported as a whole library (only playlists import). Account data export doesn't exist yet.

## Verification
- Lint clean; `tsc -b` clean; production build ok.
- Unit: 276/276 (new: `apps/web/test/guest.test.ts` 8, `packages/shared/test/playlistIO.test.ts` 6, plus others). The guest test caught a real bug: after reload the id counter ignored negative playlist ids and could reuse one. Fixed.
- E2E on the production build, serial: new `e2e/guest.spec.ts` (4 tests) passes on Chromium, Firefox and WebKit. Full-suite run: Chromium 106 pass / 3 fail, Firefox 104 / 4, WebKit 100 / 8, PWA 3/3. Causes found and fixed: (1) my new "Your data" note used a low-contrast colour (axe `color-contrast`), (2) the old test of "signed-out visitors are sent to sign in" is obsolete by design and was rewritten, (3) one sidebar test left the page before its playlist create had finished (a pre-existing race the new flow exposed). After the fixes I re-ran the affected specs (a11y, collection, shell, guest) on all three engines, plus WebKit's four other failures (touch library, lyrics scroll, lyrics perf, smoke): all pass. Those four failed only inside a 29-minute WebKit run; I attribute that to machine load but did not reproduce the failure, so that is an inference. I did **not** re-run the complete four-project matrix after the fixes.
- Screenshots inspected: `docs/screenshots/phase5/{migration-review,local-tags}.png` (guest-library.png was not opened).

## Not verified
- Cover art read from MP3/FLAC/M4A files: only an ID3 tag inside a WAV was exercised (Chromium can't decode MP3, and test fixtures are generated). music-metadata supports those formats but I did not run them.
- Large libraries (hundreds of local files, 2,000-entry playlists); import resolves at most 300 entries per file, 3 lookups at a time.
- Migration against a real Spotify-linked account (demo account used).
- No axe run on the migration dialog itself.
- Not deployed; production D1 untouched.

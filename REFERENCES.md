# References

Freq is an original product. These are the projects and products that shaped its direction, what each one
inspired, its license, and whether any of its code is in this repository.

**No external source code, assets, fonts-from-references, or lyric data from any project below is
incorporated in Freq.** Every line of the lyrics renderer, theme, and logo was written for this repo.
If that ever changes, this file must say so, name the license, and keep the notices.

*How these were studied:* on 2026-12-18 the license, description and README of each repository were read
on GitHub. Their source trees were **not** read or copied. "Inspired" below means the idea or the public
behavior of the product, not an implementation.

## Technical references

| Reference | License (as reported by GitHub) | Inspired | Code incorporated |
|---|---|---|---|
| [amll-dev/applemusic-like-lyrics](https://github.com/amll-dev/applemusic-like-lyrics) | **AGPL-3.0** | The idea of an Apple-Music-style lyric view: line focus with blur falloff, a fluid artwork-derived background, duet alignment. Freq's lyric view is its own CSS/DOM implementation (`apps/web/src/index.css` `.ly-*`, `apps/web/src/lyrics/`). | **No.** AGPL-3.0 would require publishing Freq's complete source to every network user; copying is off the table. |
| [TPAINN/aurora-player](https://github.com/TPAINN/aurora-player) | **None declared** (no LICENSE file → all rights reserved by default) | Product idea only: a browser player combining word-level synced lyrics with multi-catalog search. | **No.** Without a license there is no permission to copy. |
| [better-lyrics/better-lyrics](https://github.com/better-lyrics/better-lyrics) | **GPL-3.0** | Product idea only: time-synced lyrics with translation/romanization (not built yet; planned). | **No.** |
| [lokal-music/desktop](https://github.com/lokal-music/desktop) | **MIT** | Idea for the local-files experience (the user's own audio, no streaming account needed; built as `/local`, session-only, own implementation). | **No.** (MIT would allow reuse with a notice; we have not used it.) |
| [amll-dev/amll-ttml-db](https://github.com/amll-dev/amll-ttml-db) | **CC0-1.0** (the repository's contributions) | The TTML syllable-lyric format as a target: Freq's parser (`packages/shared/src/lyrics/ttml.ts`) reads word-timed TTML, including `ttm:agent` duets and background vocals. | **No data bundled.** CC0 covers the contributors' timing work; the underlying song lyrics are still copyrighted by their owners, so Freq does not ship or mass-import them. Users can load their own `.ttml`/`.lrc` files in `/local`. |

## Product references

| Product | Inspired | Notes |
|---|---|---|
| Spotify | Catalog structure, navigation, search, playlists, persistent playback bar. Also an actual integration: Spotify Web API + Web Playback SDK (Personal tier; see README). | Spotify marks used are Spotify's official, unmodified assets under its design guidelines. |
| Apple Music | Immersive lyrics, large type, word-by-word highlighting, duet layout. | Freq does not copy its visuals, typography or artwork. |
| TIDAL | Editorial restraint and artwork-led presentation. | Direction only. |
| Plexamp | Immersive now-playing. Built: full-screen Now Playing with artwork-derived backdrop and a distraction-free mode. Audio visualization is not built. | Direction only. |
| Roon | Rich album metadata and artist discovery. | Direction only. |
| Musixmatch | Lyrics synchronization. Optional integration exists (`MUSIXMATCH_KEY`) under their terms. Translation and romanization are **not built**. | Direction + optional API client. |

## Third-party material that *is* in the repo

| Item | License | Use |
|---|---|---|
| Geist, Inter, Manrope (variable) and IBM Plex Mono via `@fontsource*` npm packages | SIL OFL-1.1 | Self-hosted fonts: Geist for UI, Manrope for headings and the wordmark, IBM Plex Mono for timestamps, Inter as fallback. |
| Spotify logo files (`apps/web/public/spotify/`) | Spotify Design Guidelines | Attribution on Spotify content; unmodified. |
| LRCLIB (network service, not bundled) | Public API | Synced-lyrics source, shown with attribution and a report link. |

## Freq's own identity

Name **Freq**. Taglines *Feel every frequency.* and *Music, in perfect sync.* The mark is a seven-bar decaying
waveform (`apps/web/src/components/Logo.tsx`, `apps/web/public/icon.svg`) beside an uppercase **FREQ.** wordmark. Palette: background
`#101012`, surface `#19191D`, elevated `#27272C`, accent `#B5A2FF`, text `#F5F5F7` / `#A1A1AA`.

## QA tooling (stage 6)
- Playwright (Chromium, Firefox, WebKit) for e2e; `@axe-core/playwright` for WCAG A/AA checks; Lighthouse CLI against the live site. Reports are in `docs/lighthouse/`.
- Browser behaviors referenced while fixing cross-engine issues: Safari's default Tab order (links and form controls only, buttons skipped unless the "Press Tab to highlight each item" setting is on) and WebKit dispatching `pointermove` when content scrolls under a stationary cursor.

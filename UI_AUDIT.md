# Freq UI audit (before the modernization)

Audited the live site (`freq-2h2.pages.dev`, deployment `465764b7`, Jamendo catalog) with Playwright Chromium on 2026-12-18.
Screenshots: `docs/screenshots/before/` (home, search, album, artist, local, credits, login, 404 at 390/768/1280/1920; mini player, expanded player and lyrics at 390/1280).

## Measured
| Check | Result |
|---|---|
| Horizontal overflow, 8 routes x 9 widths (320-1920) | none |
| axe-core WCAG A/AA, 8 routes at 1280 and 390 | 0 violations |
| Console errors | 1 per width: the artist API 404 (bug 1) |
| Page load to network idle | 1.1-1.5 s on static routes; 2-6.5 s on Home and Search (cold Jamendo API calls) |
| Lighthouse | **not run yet** |
| Firefox / WebKit | **not run yet** (browsers are installed locally) |
| Audio playback | **unverified in Playwright**: its Chromium has no MP3 decoder, and Jamendo streams MP3. Position stayed 0:00. Needs real Chrome or a manual check |

## Findings (P0 = broken, P1 = hurts the product feel, P2 = polish)
1. **P0 Jamendo artist pages are dead.** `JamendoProvider` has no `getArtist`, so every artist link from a signed-out search 404s ("artist jamendo:artist:508810 not found").
2. **P1 Home is one shelf and half an empty screen.** No spotlight, no Continue Listening, no variety of layouts.
3. **P1 Search is a bare list.** No top result, recent searches, skeletons or keyboard navigation. Each row repeats an "Album" link, and long titles truncate hard at 390 px. No Cmd/Ctrl+K.
4. **P1 No shell structure.** No collapsible sidebar, no top bar (back/forward, search, profile), no playlists or Liked/Recently played in the nav, no tooltips.
5. **P1 Expanded player with no lyrics** (most Jamendo tracks) leaves the right half empty with one line of text. The layout should adapt.
6. **P1 Pill overuse**: search chips, "Lyrics" / "Focus mode", Play, Save are all fully rounded.
7. **P1 No light theme.** Colors are tokens already, so this is doable.
8. **P2** Home shelf titles truncate ("Epic Death for the W..."). Placeholder art shows a bare mark. No context menus or bottom sheets; the add-to-playlist dialog is the only one.
9. **P2** Icons are a custom set (stage 5); the brief asks for Lucide.
10. **P2** Fonts: Geist is the UI font and Manrope the display font. The brief wants Geist for headings, Inter for UI, Manrope for lyrics.

## Redesign plan
See the chat summary. Stages follow the brief: 1 Foundation (tokens, themes, Lucide, shell, top bar, skeleton/empty/error components) -> 2 Discovery (Home, Search, cards, album/artist) -> 3 Playback (player, expanded, queue, lyrics) -> 4 Collection (library, playlists, settings) -> 5 Responsive polish -> 6 QA (all three browsers, Lighthouse, axe, QA_REPORT.md).

## Status after stage 6
Findings from the original audit and where they ended up: shell/navigation (stage 1), discovery pages (stage 2), player bar, queue, full-screen player and the empty lyrics half (stage 3), library/playlists/settings/track menu (stage 4), bottom sheets, safe areas, short landscape (stage 5), copy/weight/eyebrow cleanup (unslop pass), cross-browser and performance (stage 6). Open items are listed in `QA_REPORT.md` ("Not verified") and the README.

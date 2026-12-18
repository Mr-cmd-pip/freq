# Freq design system

Source of truth: `apps/web/src/index.css` (tokens), `apps/web/src/motion.ts` (motion), `apps/web/src/components/` (components). Components never hard-code colors; they use the semantic Tailwind names below, which read CSS variables, so a theme is one block of variables.

## Color tokens
| Token (Tailwind name) | Dark | Light | Use |
|---|---|---|---|
| `bg` | #101012 | #f6f6f8 | page |
| `surface` | #19191d | #ffffff | sidebar, dialogs, menus |
| `raised` | #27272c | #ececf0 | elevated controls, skeletons |
| `ink` | #f5f5f7 | #16161a | primary text |
| `dim` | #a1a1aa | #55555f | secondary text (AA on bg and surface) |
| `faint` | #71717a | #71717a | decorative icons and large text only; **below 4.5:1 on dark, never for small body text** |
| `line` | #ffffff12 | #0000001a | dividers and card borders (decorative) |
| `field` | #5a5a64 | #8b8b96 | borders of inputs and outline buttons (3:1 non-text contrast) |
| `hover` | #ffffff0a | #0000000a | hover/focus wash |
| `accent` | #b5a2ff | #6a4fe0 | fills (buttons, avatar); text on it is `on-accent` |
| `accent-ink` | #b5a2ff | #5a3fd0 | accent used as *text* or an icon colour |
| `warn-bg / warn-line / warn-ink` | amber, translucent | cream / gold / brown | notices and errors |
| `scrim` | #0000009e | #16161a73 | modal backdrops |

The brand accent stays #B5A2FF in the dark theme. In the light theme a deeper violet is used, because #B5A2FF on white is about 2:1 and fails WCAG AA.
Album artwork colors (`useArtworkColors`) tint hero washes and the immersive player only; they never replace brand tokens.
The expanded player and the lyrics panel are **always dark** (`data-theme="dark"` on their roots): they sit on an artwork backdrop with white text.

## Theme
`useTheme` (`theme.ts`): `dark` (default, dark-first), `light`, `system`. Stored in `localStorage` (`freq.theme`); an inline script in `index.html` sets `data-theme` and `theme-color` before first paint. Switching cross-fades colors for 250 ms (skipped under reduced motion).

## Type
| Role | Face | Where |
|---|---|---|
| Headings, brand | Geist | h1-h3, wordmark, card titles (`font-display`) |
| Interface, body | Inter | everything else (`font-sans`) |
| Lyrics | Manrope | `.ly-line`, `.ly-static` (`font-lyrics`) |
| Times, technical metadata | IBM Plex Mono | durations, eyebrows, `<kbd>` (`font-mono`) |
All four are open-licence fonts bundled through `@fontsource` (no external font requests). Eyebrows: 11 px mono, uppercase, 0.18em tracking.

## Motion (`motion.ts`, CSS vars `--duration-*`)
Micro 150 ms, standard 250 ms, immersive 420 ms; ease `cubic-bezier(.2,.8,.2,1)`; one spring for physical movement. `MotionConfig reducedMotion="user"` plus a global `prefers-reduced-motion` CSS rule. Animate `transform`/`opacity`; the sidebar animates its width (one element, no continuous work).

## Icons
Lucide only (`lucide-react`, ISC license), through `components/icons.tsx` or imported directly at 1.75 stroke. Icons are decorative (`aria-hidden`); the button carries the accessible name.

## Components
| Component | File | Notes |
|---|---|---|
| Shell, Sidebar, TopBar | `Shell.tsx`, `Sidebar.tsx`, `TopBar.tsx` | collapsible sidebar (persisted), tooltips when collapsed, back/forward, search entry, profile/theme menu; bottom tab bar on mobile |
| Menu | `Menu.tsx` | ARIA menu: arrows, Home/End, Escape returns focus, `menuitemradio` for choices |
| Tooltip | `Tooltip.tsx` | hover and keyboard focus, `aria-describedby` |
| Skeleton, PageSkeleton | `Skeleton.tsx` | layout-matching loading placeholders |
| EmptyState, StartTile, Empty, ErrorState | `EmptyState.tsx` | what is missing, why, what to do; errors offer retry and a way home |
| PageHeader | `PageHeader.tsx` | mono eyebrow, title, subtitle |
| AlbumCard, ArtistCard, PlaylistCard, Shelf | `cards.tsx` | artwork leads; play control on hover and keyboard focus (always visible on touch); fixed square aspect, so no layout shift; scroll-snap shelves |
| Cover, Art | `ui.tsx` | `Cover` = responsive square with a Freq-mark fallback; `Art` = fixed size |
| FeaturedSpotlight | `FeaturedSpotlight.tsx` | home hero: cover-derived wash, one primary action |
| SearchCommand | `SearchCommand.tsx` | Ctrl/Cmd+K palette (ARIA combobox: focus stays in the field, arrows move `aria-activedescendant`) |
| TrackList (rows) | `TrackList.tsx` | `context="album"` drops artist/album columns; `"compact"` for narrow columns; `queue`/`offset` play a slice as part of a longer list |
| Reveal | `Reveal.tsx` | staggered entrance, once per page load; never replays when navigating back |
| MiniPlayer | `MiniPlayer.tsx` | three sections: artwork/title/artist/like/availability, transport + seek, lyrics/queue/volume/full-screen. Phones: lyrics, play, next, with seek below |
| PlaybackControls | `PlaybackControls.tsx` | `Transport`, `PlayPause` (icon cross-fade, spinner while loading), `Seek`, `Volume` (mute), `Availability` (a badge whenever the track is not a plain full stream) |
| QueuePanel | `QueuePanel.tsx` | popover above the bar or inline in the full-screen player; jump, drag or move buttons, remove, clear up next, crossfade |
| NowPlaying | `NowPlaying.tsx` | full-screen player, always dark: cover view, lyrics view, queue view (animated switch), focus mode, full screen. Without lyrics, the lyrics column says so and shows the queue |
| LyricsPanel / LyricsContent | `lyrics/` | side panel and immersive column; spring auto-scroll, word-level karaoke, honest sync badge |
Planned for later stages: ContextMenu (track actions), BottomSheet, Toast.

## Accessibility rules
WCAG 2.1 AA checked with axe in dark and light; visible `:focus-visible` ring (`accent-ink`); every icon-only control has an accessible name; touch targets 36 px or more in the new shell.

## Personal collection (stage 4)
| Piece | File | Notes |
|---|---|---|
| TrackMenu | `components/TrackMenu.tsx` | "More options for <track>" on every row: play next, add to queue, like, add to playlist, go to artist / album (items that don't apply are omitted) |
| Library toolbar | `pages/Library.tsx` | filter (title, artist, album), sort (recent / A–Z), grid or list (remembered in `freq.library.view`); match count announced via a status region |
| Playlist page | `pages/UserPlaylist.tsx` | 2×2 cover from its own tracks, song count and total minutes, Play, Shuffle, Delete; drag handle plus move up/down and remove buttons as the keyboard alternative |
| Settings | `pages/Settings.tsx` | theme, crossfade, reset lyric timing adjustments, clear recent searches, account and Spotify status, shortcut list. Only controls that act on stored state |

## Responsive polish (stage 5)
- **Menus** (`Menu.tsx`): below 640 px they are a bottom sheet (scrim, grab handle, 44 px items, safe-area padding); above it they open downward, or upward when there isn't room.
- **Safe areas**: the bottom tab bar, player bar, queue popover and page padding add `env(safe-area-inset-bottom)` (`viewport-fit=cover` was already set).
- **`short:` variant** (`max-height: 520px`): phones in landscape get the two-column full-screen player layout (cover/lyrics/queue views) instead of a stacked one.
- **Reduced motion**: Framer Motion is wrapped in `MotionConfig reducedMotion="user"`, and the lyrics backdrop drift stops; covered by a test.

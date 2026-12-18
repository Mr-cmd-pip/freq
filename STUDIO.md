# Freq Studio (Phase 4)

Route `/studio` (sidebar: Studio). A local editor for synced lyrics. **Nothing is uploaded:** audio is played from a `blob:` URL, lyric files are read with `File.text()`, waveform analysis is Web Audio in the tab, exports are `Blob` downloads. A test asserts no non-GET request is made during a full session. State lives in memory only (gone when the tab closes).

## Features
- **Import:** LRC, Enhanced LRC, TTML, plain text (file or paste). Format is detected from content (`parseLyrics`). Plain text becomes untimed lines.
- **Associate with audio:** pick any local audio file; the page plays it with its own `<audio>`; the app's player is paused on entry, and the lyric clock is pointed at this page's audio while it is open (restored on leave).
- **Waveform:** decoded locally (up to 80 MB; larger or undecodable files fall back to a plain timeline with a notice). Line markers and playhead; click/drag or ←/→ to seek.
- **Editing:** line time (type `mm:ss.xx`), Stamp (set to playhead), ∓0.1 s nudges, text, second voice, backing vocal, add/delete line, per-word start/end (marks the line hand-timed), global shift.
- **Undo/redo:** up to 200 steps; typing and repeated nudges on one line merge into one step.
- **Preview:** the same renderer as the player, driven by the studio audio.
- **Validation:** untimed lines, out-of-order, after-the-end-of-audio, backwards lines/words, words outside lines, very long lines; each message selects its line.
- **Export:** LRC, Enhanced LRC, TTML (`packages/shared/src/lyrics/edit.ts`). Unit tests parse every export back and compare text, time, duet and backing flags and word times.
- **Keys:** Space play/pause · Enter stamp selected line and advance · `[` `]` nudge · ↑↓ select · Ctrl/⌘+Z, +Shift redo.

## Semantics worth knowing
- Lines with estimated words re-spread them when times or text change. Editing a word time, or importing word-timed data, marks a line as verified; editing its text discards the hand timing (the words no longer match).
- A line's end is the next main line's start, capped at a sensible sung length, so gaps stay gaps.
- Plain LRC cannot hold word times or (portably) duets; Freq-style `v2:` and `[bg: …]` prefixes are written and read back by Freq, but other players show them as text. TTML and Enhanced LRC keep word times.

## Not done / not verified
- No axe run on the Studio page; keyboard paths are tested, screen-reader behaviour is not.
- No drag-to-retime markers on the waveform and no audio-onset auto-sync; timing is manual.
- Tested with a synthetic WAV (flat waveform) and the demo TTML, not with real music files or very long audio.
- Studio is not linked from Home; only the sidebar.

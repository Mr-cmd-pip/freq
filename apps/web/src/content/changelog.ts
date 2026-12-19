/** User-facing release notes. Newest first. Kept in step with CHANGELOG.md at the repo root. */
export interface Release { name: string; notes: string[] }
export const CHANGELOG: Release[] = [
  { name: 'Launch preparation', notes: ['First-visit welcome, About, Help and FAQ, Privacy, Terms, Feedback and this changelog.', 'Delete your account and download your account data from Settings.', 'Share previews (Open Graph) for links to Freq.'] },
  { name: 'Production hardening', notes: ['Stricter browser security headers and request limits.', 'Anonymous crash reports (switchable off in Settings → Privacy).', '“Erase everything on this device” in Settings.'] },
  { name: 'Quality of life', notes: ['Sleep timer with a gentle fade.', 'Pin playlists to the top of the sidebar.', 'Save the queue as a playlist.', 'Choose an audio output device (Chromium browsers).', '“Try again” when a track fails to start.', 'The sidebar collapses by itself on narrow windows.'] },
  { name: 'Freq Replay', notes: ['Monthly and yearly recaps built only from your own listening, with a share image you control.', 'A sample-data preview, always labelled as sample data.'] },
  { name: 'Freq Insights', notes: ['Listening statistics counted and stored on your device, with export and clear.'] },
  { name: 'Local and guest experience', notes: ['Liked songs, playlists and recently played without signing in (kept in your browser).', 'Local files: tags and cover art are read from the file; attached lyrics are remembered for the same file.', 'Import and export playlists as M3U8 or JSON.', 'Move your on-device library into an account after signing in, with a review step.'] },
  { name: 'Freq Studio', notes: ['A local editor for timing lyrics to your own music, with LRC, enhanced LRC and TTML export.'] },
  { name: 'Freq Immersive', notes: ['Full-screen lyrics with word-by-word highlighting, appearance presets, and clear messages when lyrics are missing.', 'A guest lyrics demo that needs no account.'] },
  { name: 'Catalog and providers', notes: ['Search across independent music (Jamendo) and, if you connect Spotify Premium, your Spotify library.', 'Reliability work: timeouts, fallbacks and per-source health.'] },
];

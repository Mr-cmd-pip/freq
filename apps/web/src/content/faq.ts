export const FAQ: Array<[q: string, a: string]> = [
  ['Is Freq a replacement for Spotify or Apple Music?', 'No. Freq is an independent music discovery and lyrics platform. It does not carry the major-label catalog, so many well-known artists won’t be there. If you have Spotify Premium you can connect it and play your Spotify library inside Freq, using Spotify’s own player.'],
  ['Do I need an account?', 'No. Without signing in you can search, play full-length independent tracks, try the lyrics demo, use local files, and keep liked songs and playlists in your browser. An account (through Spotify) keeps your library on Freq’s server instead, so it isn’t tied to one browser.'],
  ['Where does the music come from?', 'Full-length independent tracks come from Jamendo. Each track shows its source and licence. Spotify tracks play only for a signed-in Spotify Premium user, through Spotify. Files you add yourself never leave your device.'],
  ['Where do the lyrics come from?', 'From third-party lyric sources, named on each lyrics view. Many tracks have none. Freq says so and lets you attach your own .lrc, .ttml or .txt file. Spotify tracks don’t get lyrics in Freq.'],
  ['Why is a song or artist I know missing?', 'Freq searches independent and open catalogs, not the major labels. Try the genre and mood links on Home to discover what is here.'],
  ['Why does Spotify need Premium?', 'Spotify only allows full playback in third-party apps through its Web Playback SDK, which requires Premium.'],
  ['What does Freq store about me?', 'See the Privacy page. In short: signed out, your library, listening statistics and settings stay in your browser. Signed in, your library is also kept on Freq’s server. There is no advertising or analytics tracking.'],
  ['How do I delete my data?', 'Settings → Privacy: “Erase everything on this device” clears this browser. Signed-in users can also download their account data and delete their account there.'],
  ['Does Freq work offline?', 'The app itself opens offline after a first visit, but music, search and lyrics need a connection.'],
  ['Why do my local files disappear when I reload?', 'Browsers can’t keep access to files on your disk between visits, so add them again. Their tags and cover art are read each time, and lyrics you attached are remembered for the same file.'],
  ['Can I time lyrics myself?', 'Yes, with Studio: load your audio and a lyrics file, tap along to set timings, and export LRC, enhanced LRC or TTML. It all happens in your browser.'],
  ['How do I report a problem, or lyrics that should be removed?', 'Use Feedback for bugs and ideas, and the report link on any lyrics view for lyrics or content you hold rights to.'],
];
export const LIMITS: string[] = [
  'The catalog is independent and open music. Mainstream chart music is mostly absent.',
  'Spotify playback needs Spotify Premium and your own Spotify sign-in, and plays through Spotify’s player (no crossfade, no lyrics in Freq).',
  'Lyrics coverage is partial and depends on third-party sources. Timing quality varies; some lyrics are line-synced only.',
  'Local files must be added again each visit. Browsers decide which audio formats they can decode.',
  'Signed out, your library, history and statistics live in one browser on one device. Clearing site data deletes them; there is no sync between devices.',
  'Choosing an audio output device works only in browsers that support it (Chromium-based browsers).',
  'Statistics and Replay count listening on this device only, and don’t include Spotify.',
  'Freq has not been tested with screen readers beyond automated accessibility checks.',
];

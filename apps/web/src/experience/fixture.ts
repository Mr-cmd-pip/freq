import { parseLyrics, type Lyrics, type Track } from '@freq/shared';

/**
 * The /experience demo needs no account, provider, API key or network call beyond two static files. Both are SYNTHETIC: the audio is a
 * generated chord pattern and the words were written for this fixture. They are not a real recording or real lyrics, and the UI says so.
 * Licence and provenance: public/experience/ATTRIBUTION.md.
 */
export const DEMO_DURATION_SEC = 72;
export const DEMO_TRACK: Track = {
  id: 'demo:glass-hours', provider: 'demo', title: 'Glass Hours', durationMs: DEMO_DURATION_SEC * 1000,
  artists: [{ name: 'Test Signal (synthetic demo)' }], album: { id: 'demo:album', title: 'Freq Immersive demo' },
  playback: { kind: 'full', url: '/experience/glass-hours.wav' },
  attribution: { provider: 'demo', label: 'Freq demo fixture', url: '/experience' },
};
export const isDemo = (t: { provider: string } | undefined) => t?.provider === 'demo';

/** Moments worth jumping to, each demonstrating one capability of the lyrics engine (seconds). */
export const DEMO_MOMENTS = [
  { at: 0, label: 'Intro (instrumental)', note: 'Breathing dots count the wait until the first line.' },
  { at: 9, label: 'Background vocals', note: 'The “(slipping by)” echo sits smaller beside the lead.' },
  { at: 13, label: 'Duet', note: 'Two voices alternate; the second sits on the other side.' },
  { at: 25, label: 'Instrumental gap', note: 'A ten-second break between verses.' },
  { at: 36, label: 'Chorus', note: 'Word-by-word highlight, timed by the source.' },
] as const;

export async function loadDemoLyrics(): Promise<Lyrics> {
  const r = await fetch('/experience/glass-hours.ttml');
  if (!r.ok) throw new Error('demo lyrics file missing');
  return parseLyrics(await r.text(), { durationSec: DEMO_DURATION_SEC, source: 'Freq demo fixture (synthetic, written for this demo)' });
}

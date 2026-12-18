/** Original demo lyrics, one per format, so every lyrics-view feature can be exercised offline. */

type L = [agent: 'v1' | 'v2', start: number, text: string, wordSec: number, bg?: string];

// "Glass Hours": word-synced TTML with a duet (v1/v2), backing vocals, an intro and a 9.6 s instrumental break.
const GLASS: L[] = [
  ['v1', 6.0, 'Streetlights hum a quiet tune', 0.6],
  ['v1', 9.8, 'Glass hours slipping by', 0.6, '(slipping by)'],
  ['v2', 13.5, 'I count them one by one', 0.55],
  ['v2', 17.6, 'Under a copper moon', 0.65, '(copper moon)'],
  ['v1', 21.0, 'Nothing here is slow', 0.55],
  ['v1', 24.0, 'Nothing here is gone', 0.6],
  ['v1', 36.0, 'Hold the light, hold the light', 0.5],
  ['v2', 39.8, 'Let it spill across the floor', 0.5],
  ['v1', 43.6, 'Glass hours, glass hours', 0.55, '(oh, oh)'],
  ['v2', 46.6, 'We were never late before', 0.55],
  ['v1', 50.2, 'Hold the light, hold the light', 0.5],
  ['v2', 54.0, 'Till the morning comes no more', 0.55],
  ['v1', 58.2, 'Glass hours', 0.7],
];

const t = (n: number) => `${n.toFixed(3)}s`;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

export function glassTtml(): string {
  const ps = GLASS.map(([agent, start, text, wd, bg]) => {
    const words = text.split(' ');
    const spans = words.map((w, i) => `<span begin="${t(start + i * wd)}" end="${t(start + (i + 1) * wd)}">${esc(w)}</span>`).join(' ');
    const end = start + words.length * wd;
    const bgSpans = bg ? ` <span ttm:role="x-bg">${bg.split(' ').map((w, i) => `<span begin="${t(end - wd + i * 0.4)}" end="${t(end - wd + (i + 1) * 0.4)}">${esc(w)}</span>`).join(' ')}</span>` : '';
    return `    <p begin="${t(start)}" end="${t(end)}" ttm:agent="${agent}">${spans}${bgSpans}</p>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<tt xmlns="http://www.w3.org/ns/ttml" xmlns:ttm="http://www.w3.org/ns/ttml#metadata">
  <head><metadata><ttm:agent type="person" xml:id="v1"/><ttm:agent type="person" xml:id="v2"/></metadata></head>
  <body><div>
${ps.join('\n')}
  </div></body>
</tt>`;
}

const ELRC = `[ar:Test Signal]
[00:04.00]<00:04.00>Wires <00:04.40>sing <00:04.80>along <00:05.40>the <00:05.70>road <00:06.40>
[00:08.00]<00:08.00>Every <00:08.50>pole <00:08.90>a <00:09.10>pause <00:09.80>
[00:12.00]<00:12.00>Count <00:12.40>the <00:12.60>sparks <00:13.20>go <00:13.50>by <00:14.20>
[00:30.00]<00:30.00>Slow <00:30.60>voltage <00:31.40>home <00:32.20>
`;

const LRC = `[00:03.00]Last bus rolls past the bakery
[00:08.50]Windows fogged with someone's name
[00:14.00]Nobody here is in a hurry
[00:19.50]Every stop sounds just the same
[00:40.00]Night bus home, night bus home
[00:46.00]Carry me where the streetlights roam`;

const PLAIN = `Tides keep time on the harbor wall
Counting out what we forgot

Slow clocks answer the water's call
Whether we hear them or not`;

export type MockLyric = { format: 'ttml' | 'lrc' | 'plain'; text: string };

/** providerId -> lyrics text. Tracks 5 and 6 deliberately have none (exercises the "no lyrics" state). */
export function mockLyrics(trackId: string): MockLyric | null {
  switch (trackId) {
    case 'mock:1': return { format: 'ttml', text: glassTtml() };
    case 'mock:2': return { format: 'lrc', text: ELRC };
    case 'mock:3': return { format: 'lrc', text: LRC };
    case 'mock:4': return { format: 'plain', text: PLAIN };
    default: return null;
  }
}

export interface LyricWord { text: string; start: number; end: number }

export interface LyricLine {
  start: number;
  end: number;
  agent: 'v1' | 'v2';
  isBackground: boolean;
  /** Always populated for synced lyrics. Text includes trailing spaces, so `words.map(w => w.text).join('')` is the line. */
  words: LyricWord[];
  /** true when word timings were estimated from line timing rather than provided by the source. */
  estimated?: boolean;
}

export interface Lyrics {
  /** word = real per-word timing; line = line timing only (words estimated); static = unsynced text. */
  type: 'word' | 'line' | 'static';
  source: string;
  /** word = from the source; estimated = line timing + estimated words; none = unsynced */
  syncQuality: 'word' | 'estimated' | 'none';
  lines: LyricLine[];
}

export const lineText = (l: Pick<LyricLine, 'words'>) => l.words.map((w) => w.text).join('').trim();

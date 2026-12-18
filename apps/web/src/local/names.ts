/** Pure helpers for the local-files feature (no DOM, unit-tested). */
export const AUDIO_EXT = ['mp3', 'm4a', 'aac', 'flac', 'ogg', 'oga', 'opus', 'wav', 'weba'];
export const LYRIC_EXT = ['lrc', 'ttml', 'xml', 'txt'];
export const ACCEPT = [...AUDIO_EXT, ...LYRIC_EXT].map((e) => `.${e}`).join(',') + ',audio/*';
export const MAX_LYRICS_BYTES = 1_000_000;

export const extOf = (name: string) => (name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : '');
export const baseOf = (name: string) => (name.includes('.') ? name.slice(0, name.lastIndexOf('.')) : name);

export function kindOf(f: { name: string; type?: string }): 'audio' | 'lyrics' | null {
  const e = extOf(f.name);
  if (LYRIC_EXT.includes(e)) return 'lyrics';
  if (AUDIO_EXT.includes(e) || (f.type ?? '').startsWith('audio/')) return 'audio';
  return null;
}

/** "03 - Artist - Title.mp3" -> { artist, title }. Falls back to the whole name as the title. */
export function parseName(base: string): { artist?: string; title: string } {
  const s = base.replace(/_/g, ' ').replace(/^\s*\d{1,3}\s*[-.)]\s+/, '').trim();
  const i = s.indexOf(' - ');
  return i > 0 && i < s.length - 3 ? { artist: s.slice(0, i).trim(), title: s.slice(i + 3).trim() } : { title: s || 'Untitled' };
}

/** Key for matching `Song.mp3` with `song.LRC`: case/punctuation-insensitive. */
export const pairKey = (base: string) => base.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export function pairLyrics<A extends { id: string; base: string }, F extends { name: string }>(audio: A[], lyricFiles: F[]): { pairs: Map<string, F>; unmatched: F[] } {
  const byKey = new Map(audio.map((a) => [pairKey(a.base), a.id] as const));
  const pairs = new Map<string, F>(), unmatched: F[] = [];
  for (const f of lyricFiles) {
    const id = byKey.get(pairKey(baseOf(f.name)));
    if (id && !pairs.has(id)) pairs.set(id, f); else unmatched.push(f);
  }
  return { pairs, unmatched };
}

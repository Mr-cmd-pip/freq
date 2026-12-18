import { parseLRC } from './lrc';
import { parseTTML } from './ttml';
import type { Lyrics } from './types';

export * from './types';
export * from './estimate';
export { parseLRC } from './lrc';
export { parseTTML, parseTime } from './ttml';

/** Unsynced text -> `static` lyrics (blank lines kept as paragraph breaks). */
export function plainToStatic(text: string, source = 'Plain text'): Lyrics {
  const lines = text.replace(/\r/g, '').split('\n').map((t) => ({ start: 0, end: 0, agent: 'v1' as const, isBackground: false, words: t.trim() ? [{ text: t.trim(), start: 0, end: 0 }] : [] }));
  return { type: 'static', source, syncQuality: 'none', lines };
}

/** Pick a parser from the content. */
export function parseLyrics(text: string, opts: { durationSec?: number; source?: string } = {}): Lyrics {
  const t = text.trimStart();
  if (t.startsWith('<') && /<tt[\s>]/.test(t)) return parseTTML(text, opts);
  if (/\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]/.test(text)) return parseLRC(text, opts);
  return plainToStatic(text, opts.source);
}
export * from './timeline';
export * from './edit';

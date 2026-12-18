import { parseLyrics, type Lyrics, type Track } from '@freq/shared';
import { create } from 'zustand';
import { usePlayer } from '../player/store';
import { baseOf, kindOf, MAX_LYRICS_BYTES, pairLyrics, parseName } from './names';

/**
 * The user's own files, kept in memory only: audio is played from a blob: URL and lyric files are parsed in the browser.
 * Nothing is uploaded, stored on a server, or put in the user's library, and it is all gone when the tab closes.
 */
interface LocalState {
  tracks: Track[]; lyrics: Record<string, Lyrics>; notices: string[];
  add(files: File[]): Promise<void>;
  attach(trackId: string, file: File): Promise<string | null>;
  remove(id: string): void;
  dismiss(): void;
}

/** Duration in ms, or -1 if this browser can't decode the file. */
const probe = (url: string) => new Promise<number>((resolve) => {
  const a = new Audio(); a.preload = 'metadata';
  const done = (n: number) => { a.onloadedmetadata = a.onerror = null; a.removeAttribute('src'); a.load(); resolve(n); };
  a.onloadedmetadata = () => done(Number.isFinite(a.duration) ? Math.round(a.duration * 1000) : 0);
  a.onerror = () => done(-1);
  setTimeout(() => done(0), 8000);
  a.src = url;
});

async function readLyrics(file: File, durationMs: number): Promise<Lyrics> {
  if (file.size > MAX_LYRICS_BYTES) throw new Error('that file is too large to be a lyrics file');
  const ly = parseLyrics(await file.text(), { durationSec: durationMs > 0 ? durationMs / 1000 : undefined, source: `Your file (${file.name})` });
  if (!ly.lines.some((l) => l.words.length)) throw new Error('no lyrics found in it');
  return ly;
}

const urls = new Map<string, string>();

export const useLocal = create<LocalState>()((set, get) => ({
  tracks: [], lyrics: {}, notices: [],
  async add(files) {
    const notices: string[] = [], audio: Array<{ id: string; base: string; file: File }> = [], lyricFiles: File[] = [];
    for (const f of files) {
      const k = kindOf(f);
      if (k === 'audio') audio.push({ id: `local:${crypto.randomUUID()}`, base: baseOf(f.name), file: f });
      else if (k === 'lyrics') lyricFiles.push(f);
      else notices.push(`“${f.name}” isn’t an audio or lyrics file, so it was skipped.`);
    }
    const added: Track[] = [], lyrics: Record<string, Lyrics> = {}, ok: typeof audio = [];
    for (const a of audio) {
      const url = URL.createObjectURL(a.file), durationMs = await probe(url);
      if (durationMs < 0) { URL.revokeObjectURL(url); notices.push(`“${a.file.name}” can’t be played: this browser doesn’t support the format, or the file is damaged.`); continue; }
      urls.set(a.id, url); ok.push(a);
      const n = parseName(a.base);
      added.push({ id: a.id, provider: 'local', title: n.title, artists: [{ name: n.artist ?? 'Unknown artist' }], durationMs, playback: { kind: 'full', url }, attribution: { provider: 'local', label: 'Your file' } });
    }
    const { pairs, unmatched } = pairLyrics(ok, lyricFiles);
    for (const [id, f] of pairs) {
      try { lyrics[id] = await readLyrics(f, added.find((t) => t.id === id)!.durationMs); } catch (e) { notices.push(`Couldn’t use “${f.name}”: ${(e as Error).message}.`); }
    }
    for (const f of unmatched) notices.push(`“${f.name}” didn’t match any audio file. Name it like the audio file, or open that track’s lyrics and attach it there.`);
    set((s) => ({ tracks: [...s.tracks, ...added], lyrics: { ...s.lyrics, ...lyrics }, notices }));
  },
  async attach(trackId, file) {
    if (kindOf(file) !== 'lyrics') return 'Choose a .lrc, .ttml or .txt lyrics file.';
    try { const ly = await readLyrics(file, get().tracks.find((t) => t.id === trackId)?.durationMs ?? 0); set((s) => ({ lyrics: { ...s.lyrics, [trackId]: ly } })); return null; }
    catch (e) { return `Couldn’t use “${file.name}”: ${(e as Error).message}.`; }
  },
  remove(id) {
    const q = usePlayer.getState();
    if (q.queue[q.index]?.track.id === id && q.status === 'playing') q.togglePlay();   // pause before the blob goes away
    q.queue.filter((x) => x.track.id === id).forEach((x) => q.removeFromQueue(x.qid));
    const u = urls.get(id); if (u) URL.revokeObjectURL(u); urls.delete(id);
    set((s) => { const rest = { ...s.lyrics }; delete rest[id]; return { tracks: s.tracks.filter((t) => t.id !== id), lyrics: rest }; });
  },
  dismiss() { set({ notices: [] }); },
}));

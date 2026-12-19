import { parseLyrics, type Lyrics, type Track } from '@freq/shared';
import { create } from 'zustand';
import { usePlayer } from '../player/store';
import { baseOf, kindOf, MAX_LYRICS_BYTES, pairLyrics, parseName } from './names';
import { audioKey, recall, remember } from './associations';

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

async function readLyrics(file: File, durationMs: number): Promise<{ ly: Lyrics; text: string }> {
  if (file.size > MAX_LYRICS_BYTES) throw new Error('that file is too large to be a lyrics file');
  const text = await file.text(), ly = parseLyrics(text, { durationSec: durationMs > 0 ? durationMs / 1000 : undefined, source: `Your file (${file.name})` });
  if (!ly.lines.some((l) => l.words.length)) throw new Error('no lyrics found in it');
  return { ly, text };
}
/** Tags and cover art read from the file itself, in this tab. The library is loaded only when a file is imported. */
async function readTags(file: File) {
  try {
    const { parseBlob, selectCover } = await import('music-metadata');
    const m = await Promise.race([parseBlob(file, { skipPostHeaders: true }), new Promise<never>((_, rej) => setTimeout(() => rej(new Error('slow')), 6000))]);
    const pic = selectCover(m.common.picture);
    return { title: m.common.title?.trim(), artist: (m.common.artist ?? m.common.artists?.[0])?.trim(), album: m.common.album?.trim(), art: pic ? new Blob([pic.data as BlobPart], { type: pic.format }) : undefined, embedded: m.common.lyrics?.[0]?.text?.trim() };
  } catch { return null; }   // unreadable tags are normal (wav, odd files): fall back to the file name
}

const urls = new Map<string, string>(), keys = new Map<string, string>();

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
    const added: Track[] = [], lyrics: Record<string, Lyrics> = {}, ok: typeof audio = [], embedded = new Map<string, string>();
    for (const a of audio) {
      const url = URL.createObjectURL(a.file), durationMs = await probe(url);
      if (durationMs < 0) { URL.revokeObjectURL(url); notices.push(`“${a.file.name}” can’t be played: this browser doesn’t support the format, or the file is damaged.`); continue; }
      urls.set(a.id, url); ok.push(a); keys.set(a.id, audioKey(a.file));
      const n = parseName(a.base), tags = await readTags(a.file), artUrl = tags?.art ? URL.createObjectURL(tags.art) : undefined;
      if (artUrl) urls.set(`${a.id}#art`, artUrl);
      if (tags?.embedded && tags.embedded.length > 20) embedded.set(a.id, tags.embedded);
      added.push({ id: a.id, provider: 'local', title: tags?.title || n.title, artists: [{ name: tags?.artist || n.artist || 'Unknown artist' }], album: tags?.album ? { id: `local:album:${tags.album}`, title: tags.album } : undefined, artworkUrl: artUrl, durationMs, playback: { kind: 'full', url }, attribution: { provider: 'local', label: 'Your file' } });
    }
    const { pairs, unmatched } = pairLyrics(ok, lyricFiles);
    for (const [id, f] of pairs) {
      try { const r = await readLyrics(f, added.find((t) => t.id === id)!.durationMs); lyrics[id] = r.ly; remember(keys.get(id)!, r.text, f.name); } catch (e) { notices.push(`Couldn’t use “${f.name}”: ${(e as Error).message}.`); }
    }
    for (const t of added) {   // no file next to it: a lyrics file you attached to this same audio file on an earlier visit, then lyrics embedded in its tags
      if (lyrics[t.id]) continue;
      const saved = recall(keys.get(t.id)!), emb = embedded.get(t.id);
      if (saved) lyrics[t.id] = parseLyrics(saved.text, { durationSec: t.durationMs / 1000, source: `Your file (${saved.name}, remembered on this device)` });
      else if (emb) lyrics[t.id] = parseLyrics(emb, { durationSec: t.durationMs / 1000, source: 'Embedded in the audio file' });
    }
    for (const f of unmatched) notices.push(`“${f.name}” didn’t match any audio file. Name it like the audio file, or open that track’s lyrics and attach it there.`);
    set((s) => ({ tracks: [...s.tracks, ...added], lyrics: { ...s.lyrics, ...lyrics }, notices }));
  },
  async attach(trackId, file) {
    if (kindOf(file) !== 'lyrics') return 'Choose a .lrc, .ttml or .txt lyrics file.';
    try { const { ly, text } = await readLyrics(file, get().tracks.find((t) => t.id === trackId)?.durationMs ?? 0); set((s) => ({ lyrics: { ...s.lyrics, [trackId]: ly } })); const k = keys.get(trackId); if (k) remember(k, text, file.name); return null; }
    catch (e) { return `Couldn’t use “${file.name}”: ${(e as Error).message}.`; }
  },
  remove(id) {
    const q = usePlayer.getState();
    if (q.queue[q.index]?.track.id === id && q.status === 'playing') q.togglePlay();   // pause before the blob goes away
    q.queue.filter((x) => x.track.id === id).forEach((x) => q.removeFromQueue(x.qid));
    for (const k of [id, `${id}#art`]) { const u = urls.get(k); if (u) URL.revokeObjectURL(u); urls.delete(k); }
    keys.delete(id);
    set((s) => { const rest = { ...s.lyrics }; delete rest[id]; return { tracks: s.tracks.filter((t) => t.id !== id), lyrics: rest }; });
  },
  dismiss() { set({ notices: [] }); },
}));

import { insertLine, lineText, parseLyrics, plainToStatic, removeLine, retime, setLineFlags, setLineStart, setLineText, setWordTime, shiftAll, toEditable, type Lyrics } from '@freq/shared';
import { create } from 'zustand';

/** In-memory editing session with undo/redo. Nothing here is uploaded or persisted: it ends when the tab closes. */
interface Studio {
  doc: Lyrics | null; past: Lyrics[]; future: Lyrics[]; duration: number; fileName: string;
  lastKey: string; lastAt: number;
  load(text: string, name: string): void;
  setDuration(sec: number): void;
  /** Apply an edit. Edits with the same `key` within 700 ms (typing, nudging) share one undo step. */
  edit(f: (d: Lyrics, dur: number) => Lyrics, key?: string): void;
  undo(): void; redo(): void;
}

const CAP = 200;
export const useStudio = create<Studio>((set, get) => ({
  doc: null, past: [], future: [], duration: 0, fileName: '', lastKey: '', lastAt: 0,
  load(text, name) {
    const parsed = parseLyrics(text, { source: `Your file (${name})` });
    const doc = retime(toEditable(parsed.lines.length ? parsed : plainToStatic(text)), get().duration || undefined);
    set({ doc, past: [], future: [], fileName: name, lastKey: '' });
  },
  setDuration: (duration) => set({ duration }),
  edit(f, key = '') {
    const { doc, past, duration, lastKey, lastAt } = get(); if (!doc) return;
    const next = f(doc, duration || Infinity), now = Date.now();
    if (next === doc) return;
    const merge = !!key && key === lastKey && now - lastAt < 700;
    set({ doc: next, past: merge ? past : [...past, doc].slice(-CAP), future: [], lastKey: key, lastAt: now });
  },
  undo() { const { past, doc, future } = get(); if (!past.length || !doc) return; set({ doc: past.at(-1)!, past: past.slice(0, -1), future: [doc, ...future], lastKey: '' }); },
  redo() { const { future, doc, past } = get(); if (!future.length || !doc) return; set({ doc: future[0]!, future: future.slice(1), past: [...past, doc], lastKey: '' }); },
}));
export const ops = { insertLine, removeLine, setLineFlags, setLineStart, setLineText, setWordTime, shiftAll, lineText };

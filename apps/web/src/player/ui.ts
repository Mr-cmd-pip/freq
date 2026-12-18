import { create } from 'zustand';

interface Ui {
  lyricsOpen: boolean; expanded: boolean; focus: boolean;
  toggleLyrics(): void; setLyrics(o: boolean): void;
  /** The full-screen "Now playing" view. Closing it also leaves distraction-free mode. */
  setExpanded(o: boolean): void; toggleExpanded(): void;
  /** Distraction-free listening: opens the full-screen view and hides all chrome while idle. */
  setFocus(o: boolean): void; toggleFocus(): void;
}

export const useUi = create<Ui>((set, get) => ({
  lyricsOpen: false, expanded: false, focus: false,
  toggleLyrics: () => set((s) => ({ lyricsOpen: !s.lyricsOpen })),
  setLyrics: (lyricsOpen) => set({ lyricsOpen }),
  setExpanded: (expanded) => set(expanded ? { expanded } : { expanded, focus: false }),
  toggleExpanded: () => get().setExpanded(!get().expanded),
  setFocus: (focus) => set(focus ? { focus, expanded: true, lyricsOpen: false } : { focus }),
  toggleFocus: () => get().setFocus(!get().focus),
}));

import { create } from 'zustand';

interface Ui {
  lyricsOpen: boolean; expanded: boolean; focus: boolean; lyricsView: boolean;
  toggleLyrics(): void; setLyrics(o: boolean): void;
  /** The full-screen "Now playing" view. Closing it also leaves distraction-free mode and the lyrics view. */
  setExpanded(o: boolean): void; toggleExpanded(): void;
  /** Distraction-free listening: opens the full-screen view and hides all chrome while idle. */
  setFocus(o: boolean): void; toggleFocus(): void;
  /** Immersive lyrics: the full-screen view shows lyrics next to the controls instead of the large cover. */
  setLyricsView(o: boolean): void; toggleLyricsView(): void;
}

export const useUi = create<Ui>((set, get) => ({
  lyricsOpen: false, expanded: false, focus: false, lyricsView: false,
  toggleLyrics: () => set((s) => ({ lyricsOpen: !s.lyricsOpen })),
  setLyrics: (lyricsOpen) => set({ lyricsOpen }),
  setExpanded: (expanded) => set(expanded ? { expanded } : { expanded, focus: false, lyricsView: false }),
  toggleExpanded: () => get().setExpanded(!get().expanded),
  setFocus: (focus) => set(focus ? { focus, expanded: true, lyricsOpen: false } : { focus }),
  toggleFocus: () => get().setFocus(!get().focus),
  setLyricsView: (lyricsView) => set(lyricsView ? { lyricsView, expanded: true, lyricsOpen: false } : { lyricsView }),
  toggleLyricsView: () => get().setLyricsView(!get().lyricsView),
}));

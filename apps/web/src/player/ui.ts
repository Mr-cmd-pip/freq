import { create } from 'zustand';

interface Ui {
  lyricsOpen: boolean; expanded: boolean; focus: boolean; lyricsView: boolean; queueView: boolean; queueOpen: boolean;
  toggleLyrics(): void; setLyrics(o: boolean): void;
  /** The full-screen "Now playing" view. Closing it also leaves distraction-free mode and the lyrics/queue views. */
  setExpanded(o: boolean): void; toggleExpanded(): void;
  /** Distraction-free listening: opens the full-screen view and hides all chrome while idle. */
  setFocus(o: boolean): void; toggleFocus(): void;
  /** Immersive lyrics: the full-screen view shows lyrics next to the controls instead of the large cover. */
  setLyricsView(o: boolean): void; toggleLyricsView(): void;
  /** Queue inside the full-screen view (replaces the lyrics column); outside it, the queue is a popover. */
  setQueueView(o: boolean): void; toggleQueueView(): void;
  setQueueOpen(o: boolean): void; toggleQueue(): void;
}

export const useUi = create<Ui>((set, get) => ({
  lyricsOpen: false, expanded: false, focus: false, lyricsView: false, queueView: false, queueOpen: false,
  toggleLyrics: () => set((s) => ({ lyricsOpen: !s.lyricsOpen })),
  setLyrics: (lyricsOpen) => set({ lyricsOpen }),
  setExpanded: (expanded) => set(expanded ? { expanded, queueOpen: false } : { expanded, focus: false, lyricsView: false, queueView: false }),
  toggleExpanded: () => get().setExpanded(!get().expanded),
  setFocus: (focus) => set(focus ? { focus, expanded: true, lyricsOpen: false, queueOpen: false } : { focus }),
  toggleFocus: () => get().setFocus(!get().focus),
  setLyricsView: (lyricsView) => set(lyricsView ? { lyricsView, queueView: false, expanded: true, lyricsOpen: false, queueOpen: false } : { lyricsView }),
  toggleLyricsView: () => get().setLyricsView(!get().lyricsView),
  setQueueView: (queueView) => set(queueView ? { queueView, lyricsView: false, expanded: true, lyricsOpen: false, queueOpen: false } : { queueView }),
  toggleQueueView: () => get().setQueueView(!get().queueView),
  setQueueOpen: (queueOpen) => set({ queueOpen }),
  toggleQueue: () => set((s) => ({ queueOpen: !s.queueOpen })),
}));

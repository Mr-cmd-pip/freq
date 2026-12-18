import { create } from 'zustand';

export const useUi = create<{ lyricsOpen: boolean; toggleLyrics(): void; setLyrics(o: boolean): void }>((set) => ({
  lyricsOpen: false,
  toggleLyrics: () => set((s) => ({ lyricsOpen: !s.lyricsOpen })),
  setLyrics: (lyricsOpen) => set({ lyricsOpen }),
}));

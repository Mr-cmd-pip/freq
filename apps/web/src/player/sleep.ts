import { create } from 'zustand';

/** Sleep timer: stop after N minutes (with a gentle fade) or at the end of the current track. Lives for this tab only. */
interface Sleep { endsAt: number | null; atTrackEnd: boolean; minutes(n: number): void; trackEnd(): void; cancel(): void }
let timer: ReturnType<typeof setTimeout> | undefined;
export const FADE_S = 8;

export const useSleep = create<Sleep>()((set) => ({
  endsAt: null, atTrackEnd: false,
  minutes(n) {
    clearTimeout(timer);
    const endsAt = Date.now() + n * 60_000;
    // the fade itself belongs to the player (it owns the audio); imported lazily so this file has no cycle
    timer = setTimeout(() => { set({ endsAt: null }); void import('./store').then((m) => m.usePlayer.getState().sleepStop(FADE_S)); }, n * 60_000);
    set({ endsAt, atTrackEnd: false });
  },
  trackEnd() { clearTimeout(timer); set({ endsAt: null, atTrackEnd: true }); },
  cancel() { clearTimeout(timer); set({ endsAt: null, atTrackEnd: false }); },
}));

import type { Track } from '@freq/shared';
import { create } from 'zustand';

const KEY = 'freq.device.plays', MAX = 20;
const read = (): Track[] => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
const write = (v: Track[]) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* not persisted */ } };

/** What was played on this device, kept in this browser only (never sent anywhere). Lets signed-out listeners pick up where they were. Spotify and local files are not recorded. */
export const useDevicePlays = create<{ items: Track[]; add(t: Track): void; clear(): void }>((set, get) => ({
  items: read(),
  add(t) { if (t.provider === 'local' || t.provider === 'spotify') return; const items = [t, ...get().items.filter((x) => x.id !== t.id)].slice(0, MAX); write(items); set({ items }); },
  clear() { write([]); set({ items: [] }); },
}));

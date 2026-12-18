import { create } from 'zustand';

const KEY = 'freq.recentSearches', MAX = 8;
const read = (): string[] => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, MAX) : []; } catch { return []; } };
const write = (v: string[]) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* not persisted */ } };

/** Recent searches live only in this browser (localStorage); nothing is sent anywhere. */
export const useRecent = create<{ items: string[]; add(q: string): void; remove(q: string): void; clear(): void }>((set, get) => ({
  items: read(),
  add(q) { const t = q.trim(); if (t.length < 2) return; const v = [t, ...get().items.filter((x) => x.toLowerCase() !== t.toLowerCase())].slice(0, MAX); write(v); set({ items: v }); },
  remove(q) { const v = get().items.filter((x) => x !== q); write(v); set({ items: v }); },
  clear() { write([]); set({ items: [] }); },
}));

/** Curated starting points (labels only: each opens a normal search). */
export const GENRES: Array<[label: string, query: string, hue: number]> = [
  ['Lofi', 'lofi', 262], ['Ambient', 'ambient', 200], ['Electronic', 'electronic', 300], ['Rock', 'rock', 10], ['Jazz', 'jazz', 40],
  ['Cinematic', 'cinematic', 340], ['Hip hop', 'hip hop', 150], ['Acoustic', 'acoustic', 80], ['Chill', 'chill', 220], ['Classical', 'classical', 20],
];

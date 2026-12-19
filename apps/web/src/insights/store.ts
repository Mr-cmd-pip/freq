import type { ListenEvent } from '@freq/shared';
import { create } from 'zustand';

/**
 * Listening history, kept in this browser's IndexedDB and nowhere else (not in the account, not on a server).
 * Signed in or not, it stays on the device it was heard on. Recording can be paused; the history can be exported or erased.
 */
const DB = 'freq-insights', STORE = 'events', ENABLED = 'freq.insights.enabled', MAX_EVENTS = 100_000;

let dbp: Promise<IDBDatabase> | null = null;
const open = () => (dbp ??= new Promise((res, rej) => {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore(STORE, { autoIncrement: true });
  r.onsuccess = () => res(r.result); r.onerror = () => { dbp = null; rej(r.error); };
}));
const tx = async <T,>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
  const db = await open();
  return new Promise((res, rej) => { const r = f(db.transaction(STORE, mode).objectStore(STORE)); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
};

export const isEnabled = () => { try { return localStorage.getItem(ENABLED) !== '0'; } catch { return true; } };

interface InsightsState { events: ListenEvent[]; loaded: boolean; error: string | null; enabled: boolean; load(): Promise<void>; setEnabled(v: boolean): void; clear(): Promise<void> }
export const useInsights = create<InsightsState>()((set) => ({
  events: [], loaded: false, error: null, enabled: isEnabled(),
  async load() {
    try { const all = await tx<ListenEvent[]>('readonly', (s) => s.getAll()); set({ events: all.sort((a, b) => a.t - b.t), loaded: true, error: null }); }
    catch { set({ loaded: true, error: 'This browser wouldn’t let Freq read your listening history (private mode or blocked storage).' }); }
  },
  setEnabled(v) { try { localStorage.setItem(ENABLED, v ? '1' : '0'); } catch { /* still applies for this tab */ } set({ enabled: v }); },
  async clear() { await tx('readwrite', (s) => s.clear()); set({ events: [], loaded: true, error: null }); },
}));

/** Append one event (best effort: a failed write must never disturb playback). */
export async function addEvent(e: ListenEvent) {
  if (!isEnabled()) return;
  try {
    await tx('readwrite', (s) => s.add(e));
    if (useInsights.getState().loaded) useInsights.setState((s) => ({ events: [...s.events, e] }));
    if ((await tx<number>('readonly', (s) => s.count())) > MAX_EVENTS) await trim();
  } catch { /* storage unavailable: that listen just isn't recorded */ }
}
async function trim() {   // drop the oldest 5% so the store can't grow without bound
  const db = await open();
  await new Promise<void>((res) => { const s = db.transaction(STORE, 'readwrite').objectStore(STORE); let n = MAX_EVENTS * 0.05; const c = s.openCursor(); c.onsuccess = () => { const cur = c.result; if (cur && n-- > 0) { cur.delete(); cur.continue(); } else res(); }; c.onerror = () => res(); });
  void useInsights.getState().load();
}

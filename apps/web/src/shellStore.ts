import { create } from 'zustand';

const get = (k: string, d: boolean) => { try { const v = localStorage.getItem(k); return v === null ? d : v === '1'; } catch { return d; } };
const put = (k: string, v: boolean) => { try { localStorage.setItem(k, v ? '1' : '0'); } catch { /* not persisted */ } };

export const LYRICS_W = { min: 320, max: 640, def: 448 };
const clampW = (v: number) => Math.round(Math.min(LYRICS_W.max, Math.max(LYRICS_W.min, v)));
export const usePanel = create<{ width: number; set(w: number): void }>((set) => ({
  width: ((): number => { try { return clampW(Number(localStorage.getItem('freq.lyrics.width')) || LYRICS_W.def); } catch { return LYRICS_W.def; } })(),
  set(w) { const width = clampW(w); try { localStorage.setItem('freq.lyrics.width', String(width)); } catch { /* not persisted */ } set({ width }); },
}));

export type LibView = 'grid' | 'list';
export const useLibView = create<{ view: LibView; set(v: LibView): void }>((set) => ({
  view: ((): LibView => { try { return localStorage.getItem('freq.library.view') === 'list' ? 'list' : 'grid'; } catch { return 'grid'; } })(),
  set(view) { try { localStorage.setItem('freq.library.view', view); } catch { /* not persisted */ } set({ view }); },
}));

/** Below this width the sidebar collapses to icons by itself (the saved preference is untouched and returns when there is room). */
export const NARROW_PX = 1100;
const mq = typeof matchMedia === 'function' ? matchMedia(`(max-width: ${NARROW_PX - 1}px)`) : null;
const derive = (pref: boolean, narrow: boolean, forceOpen: boolean) => (narrow ? !forceOpen : pref);

/** Layout preferences that survive reloads: sidebar collapsed, playlist section open, pinned playlists. */
export const useShell = create<{ collapsed: boolean; pref: boolean; narrow: boolean; forceOpen: boolean; playlistsOpen: boolean; pinned: string[]; toggleCollapsed(): void; togglePlaylists(): void; togglePin(id: string): void }>((set, getS) => ({
  pref: get('freq.sidebar.collapsed', false), narrow: !!mq?.matches, forceOpen: false,
  collapsed: derive(get('freq.sidebar.collapsed', false), !!mq?.matches, false),
  playlistsOpen: get('freq.sidebar.playlists', true),
  pinned: ((): string[] => { try { const v = JSON.parse(localStorage.getItem('freq.pinned') ?? '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, 50) : []; } catch { return []; } })(),
  toggleCollapsed() {
    const s = getS();
    if (s.narrow) { const forceOpen = !s.forceOpen; set({ forceOpen, collapsed: derive(s.pref, true, forceOpen) }); return; }   // narrow: expand/collapse for now, don't touch the saved preference
    const pref = !s.pref; put('freq.sidebar.collapsed', pref); set({ pref, collapsed: pref });
  },
  togglePlaylists() { const v = !getS().playlistsOpen; put('freq.sidebar.playlists', v); set({ playlistsOpen: v }); },
  togglePin(id) {
    const cur = getS().pinned, pinned = cur.includes(id) ? cur.filter((x) => x !== id) : [id, ...cur].slice(0, 50);
    try { localStorage.setItem('freq.pinned', JSON.stringify(pinned)); } catch { /* not persisted */ }
    set({ pinned });
  },
}));
mq?.addEventListener('change', (e) => { const s = useShell.getState(); useShell.setState({ narrow: e.matches, forceOpen: false, collapsed: derive(s.pref, e.matches, false) }); });

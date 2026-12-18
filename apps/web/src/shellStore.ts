import { create } from 'zustand';

const get = (k: string, d: boolean) => { try { const v = localStorage.getItem(k); return v === null ? d : v === '1'; } catch { return d; } };
const put = (k: string, v: boolean) => { try { localStorage.setItem(k, v ? '1' : '0'); } catch { /* not persisted */ } };

export type LibView = 'grid' | 'list';
export const useLibView = create<{ view: LibView; set(v: LibView): void }>((set) => ({
  view: ((): LibView => { try { return localStorage.getItem('freq.library.view') === 'list' ? 'list' : 'grid'; } catch { return 'grid'; } })(),
  set(view) { try { localStorage.setItem('freq.library.view', view); } catch { /* not persisted */ } set({ view }); },
}));

/** Layout preferences that survive reloads: sidebar collapsed, playlist section open. */
export const useShell = create<{ collapsed: boolean; playlistsOpen: boolean; toggleCollapsed(): void; togglePlaylists(): void }>((set, getS) => ({
  collapsed: get('freq.sidebar.collapsed', false),
  playlistsOpen: get('freq.sidebar.playlists', true),
  toggleCollapsed() { const v = !getS().collapsed; put('freq.sidebar.collapsed', v); set({ collapsed: v }); },
  togglePlaylists() { const v = !getS().playlistsOpen; put('freq.sidebar.playlists', v); set({ playlistsOpen: v }); },
}));

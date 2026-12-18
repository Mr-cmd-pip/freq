import type { Album, Track } from '@freq/shared';
import { create } from 'zustand';
import { api, type PlaylistSummary } from './api';

type AlbumRef = Omit<Album, 'tracks'>;
interface Lib {
  loaded: boolean; error: string | null;
  likes: Track[]; likeIds: Set<string>; albums: AlbumRef[]; albumIds: Set<string>; playlists: PlaylistSummary[]; history: Track[];
  load(): Promise<void>; reset(): void; clearError(): void;
  toggleLike(t: Track): Promise<void>; toggleAlbum(a: AlbumRef): Promise<void>;
  createPlaylist(name: string): Promise<PlaylistSummary | null>; addToPlaylist(id: number, t: Track): Promise<boolean>;
  recordPlay(t: Track): void;
}
const empty = { loaded: false, error: null, likes: [], likeIds: new Set<string>(), albums: [], albumIds: new Set<string>(), playlists: [], history: [] };
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

export const useLibrary = create<Lib>((set, get) => ({
  ...empty,
  async load() {
    try {
      const [l, a, p, h] = await Promise.all([api.likes(), api.savedAlbums(), api.playlists(), api.history()]);
      set({ loaded: true, error: null, likes: l.items, likeIds: new Set(l.items.map((t) => t.id)), albums: a.items, albumIds: new Set(a.items.map((x) => x.id)), playlists: p.items, history: h.items });
    } catch (e) { set({ loaded: true, error: `Couldn’t load your library: ${msg(e)}` }); }
  },
  reset() { set({ ...empty, likeIds: new Set(), albumIds: new Set() }); },
  clearError() { set({ error: null }); },

  // Optimistic: flip immediately, roll back and show the error if the server says no.
  async toggleLike(t) {
    const had = get().likeIds.has(t.id), before = { likes: get().likes, likeIds: get().likeIds };
    const likes = had ? before.likes.filter((x) => x.id !== t.id) : [t, ...before.likes];
    set({ likes, likeIds: new Set(likes.map((x) => x.id)) });
    try { await (had ? api.unlike(t.id) : api.like(t)); } catch (e) { set({ ...before, error: `Couldn’t ${had ? 'remove' : 'save'} “${t.title}”: ${msg(e)}` }); }
  },
  async toggleAlbum(a) {
    const had = get().albumIds.has(a.id), before = { albums: get().albums, albumIds: get().albumIds };
    const albums = had ? before.albums.filter((x) => x.id !== a.id) : [a, ...before.albums];
    set({ albums, albumIds: new Set(albums.map((x) => x.id)) });
    try { await (had ? api.unsaveAlbum(a.id) : api.saveAlbum(a)); } catch (e) { set({ ...before, error: `Couldn’t ${had ? 'remove' : 'save'} “${a.title}”: ${msg(e)}` }); }
  },
  async createPlaylist(name) {
    try { const p = await api.createPlaylist(name); set((s) => ({ playlists: [{ ...p, trackCount: 0 }, ...s.playlists] })); return { ...p, trackCount: 0 }; }
    catch (e) { set({ error: `Couldn’t create the playlist: ${msg(e)}` }); return null; }
  },
  async addToPlaylist(id, t) {
    try { await api.addToPlaylist(id, t); set((s) => ({ playlists: s.playlists.map((p) => (p.id === id ? { ...p, trackCount: p.trackCount + 1 } : p)) })); return true; }
    catch (e) { set({ error: `Couldn’t add “${t.title}”: ${msg(e)}` }); return false; }
  },
  recordPlay(t) {
    set((s) => ({ history: [t, ...s.history.filter((x) => x.id !== t.id)].slice(0, 50) }));
    api.addHistory(t).catch(() => {}); // history is best-effort; never interrupt playback for it
  },
}));

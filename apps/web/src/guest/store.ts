import type { Album, Track } from '@freq/shared';
import { providerPolicy } from '@freq/shared';

/**
 * Guest library: liked songs, saved albums, playlists and recently played, kept in this browser's localStorage and nowhere else.
 * It mirrors the server library's shapes so the rest of the app doesn't care which one it is talking to. Signed in = the server (account);
 * signed out = this file (device). Spotify content is never kept here (its terms forbid persistent copies), and neither are local files.
 */
type AlbumRef = Omit<Album, 'tracks'>;
export interface GPlaylist { id: number; name: string; createdAt: number; updatedAt: number; items: Array<{ itemId: number; track: Track }> }
export interface GuestData { v: 1; likes: Track[]; albums: AlbumRef[]; playlists: GPlaylist[]; history: Track[]; nextId: number }

const KEY = 'freq.guest.v1', MAX_BYTES = 4_000_000;
const blank = (): GuestData => ({ v: 1, likes: [], albums: [], playlists: [], history: [], nextId: 1 });
/** Only providers that allow keeping a reference (not Spotify, not files on the user's disk). */
export const storable = (t: { provider: string }) => t.provider !== 'local' && providerPolicy(t.provider).queueClass === 'other';

const arr = <T>(v: unknown, ok: (x: unknown) => boolean): T[] => (Array.isArray(v) ? (v.filter(ok) as T[]) : []);
const isTrack = (x: unknown) => !!x && typeof x === 'object' && typeof (x as Track).id === 'string' && typeof (x as Track).title === 'string' && storable(x as Track);
const isAlbum = (x: unknown) => !!x && typeof x === 'object' && typeof (x as AlbumRef).id === 'string' && (x as AlbumRef).provider !== 'spotify';

/** Anything read back is untrusted (older versions, hand edits): keep only well-formed entries. */
export function sanitize(raw: unknown): GuestData {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>, d = blank();
  d.likes = arr<Track>(o.likes, isTrack); d.albums = arr<AlbumRef>(o.albums, isAlbum); d.history = arr<Track>(o.history, isTrack).slice(0, 50);
  d.playlists = arr<GPlaylist>(o.playlists, (p) => !!p && typeof (p as GPlaylist).name === 'string' && typeof (p as GPlaylist).id === 'number')
    .map((p) => ({ id: p.id, name: String(p.name).slice(0, 100), createdAt: Number(p.createdAt) || 0, updatedAt: Number(p.updatedAt) || 0, items: arr<GPlaylist['items'][number]>(p.items, (i) => !!i && isTrack((i as { track: unknown }).track) && typeof (i as { itemId: unknown }).itemId === 'number') }));
  const maxId = Math.max(0, ...d.playlists.flatMap((p) => [p.id, ...p.items.map((i) => i.itemId)]).map(Math.abs));
  d.nextId = Math.max(Number(o.nextId) || 1, maxId + 1);
  return d;
}

let cache: GuestData | null = null;
export function read(): GuestData {
  if (cache) return cache;
  try { cache = sanitize(JSON.parse(localStorage.getItem(KEY) ?? 'null')); } catch { cache = blank(); }
  return cache;
}
export class GuestStorageError extends Error {}
function write(d: GuestData) {
  const json = JSON.stringify(d);
  if (json.length > MAX_BYTES) throw new GuestStorageError('Your on-device library is full. Remove something, or sign in to keep more.');
  try { localStorage.setItem(KEY, json); cache = d; } catch { throw new GuestStorageError('This browser would not save to this device (storage is full or blocked).'); }
}
const save = (f: (d: GuestData) => GuestData | void) => { const d = structuredClone(read()); write(f(d) ?? d); };

export const isEmpty = (d = read()) => !d.likes.length && !d.albums.length && !d.playlists.length && !d.history.length;
export const clearAll = () => { cache = blank(); try { localStorage.removeItem(KEY); } catch { /* nothing to remove */ } };
/** Neat copy for the "Export my data" button. */
export const exportJson = () => JSON.stringify({ app: 'freq', kind: 'guest-library', exportedAt: new Date().toISOString(), data: read() }, null, 2);

// ── same surface as the server library routes ──
const lite = (t: Track): Track => ({ ...t, alternates: undefined });
export const guest = {
  snapshot: (): GuestData => read(),
  likes: async () => ({ items: read().likes }),
  like: async (t: Track) => { if (!storable(t)) return; save((d) => { d.likes = [lite(t), ...d.likes.filter((x) => x.id !== t.id)]; }); },
  unlike: async (id: string) => save((d) => { d.likes = d.likes.filter((x) => x.id !== id); }),
  savedAlbums: async () => ({ items: read().albums }),
  saveAlbum: async (a: AlbumRef) => { if (a.provider === 'spotify') return; save((d) => { d.albums = [a, ...d.albums.filter((x) => x.id !== a.id)]; }); },
  unsaveAlbum: async (id: string) => save((d) => { d.albums = d.albums.filter((x) => x.id !== id); }),
  history: async () => ({ items: read().history }),
  addHistory: async (t: Track) => { if (storable(t)) save((d) => { d.history = [lite(t), ...d.history.filter((x) => x.id !== t.id)].slice(0, 50); }); },
  playlists: async () => ({ items: [...read().playlists].sort((a, b) => b.updatedAt - a.updatedAt).map((p) => ({ id: p.id, name: p.name, trackCount: p.items.length, updatedAt: p.updatedAt })) }),
  createPlaylist: async (name: string) => { let out!: GPlaylist; save((d) => { out = { id: -d.nextId++, name: name.trim().slice(0, 100), createdAt: Date.now(), updatedAt: Date.now(), items: [] }; d.playlists.unshift(out); }); return { id: out.id, name: out.name, trackCount: 0, updatedAt: out.updatedAt }; },
  userPlaylist: async (id: number) => { const p = read().playlists.find((x) => x.id === id); if (!p) throw new Error('Playlist not found.'); return { id: p.id, name: p.name, items: p.items }; },
  renamePlaylist: async (id: number, name: string) => save((d) => { const p = d.playlists.find((x) => x.id === id); if (p) { p.name = name.trim().slice(0, 100); p.updatedAt = Date.now(); } }),
  deletePlaylist: async (id: number) => save((d) => { d.playlists = d.playlists.filter((x) => x.id !== id); }),
  addToPlaylist: async (id: number, t: Track) => { if (!storable(t)) throw new GuestStorageError('This track can’t be saved to a playlist.'); let itemId = 0; save((d) => { const p = d.playlists.find((x) => x.id === id); if (!p) throw new Error('Playlist not found.'); itemId = -d.nextId++; p.items.push({ itemId, track: lite(t) }); p.updatedAt = Date.now(); }); return { itemId }; },
  reorderPlaylist: async (id: number, ids: number[]) => save((d) => { const p = d.playlists.find((x) => x.id === id); if (p) p.items = ids.map((i) => p.items.find((x) => x.itemId === i)!).filter(Boolean); }),
  removeFromPlaylist: async (id: number, itemId: number) => save((d) => { const p = d.playlists.find((x) => x.id === id); if (p) { p.items = p.items.filter((x) => x.itemId !== itemId); p.updatedAt = Date.now(); } }),
};

import { normalize, type Track } from '@freq/shared';
import { api, serverApi } from '../api';
import { guest, storable } from './store';

/** Tracks that may be written to a file: Spotify's terms don't allow keeping copies of its details, and local files aren't ours to describe elsewhere. */
export function exportable(tracks: Track[]) { const ok = tracks.filter((t) => storable(t)); return { ok, left: tracks.length - ok.length }; }

export function download(name: string, mime: string, body: string) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([body], { type: mime })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
export const safeName = (s: string) => (s.replace(/[^\p{L}\p{N}._ -]+/gu, '').trim().slice(0, 60) || 'playlist');

export interface Resolved { tracks: Track[]; missed: string[]; skipped: number }
/** Turn parsed playlist entries back into catalog tracks: by exact id when we wrote it, else by the best title+artist match. At most 3 lookups at a time. */
export async function resolveEntries(entries: Array<{ id?: string; title: string; artist?: string }>, onProgress?: (done: number, total: number) => void): Promise<Resolved> {
  const out: Array<Track | null> = new Array(entries.length).fill(null), missed: string[] = [];
  let skipped = 0, next = 0, done = 0;
  const one = async (i: number) => {
    const e = entries[i]!;
    try {
      if (e.id && !e.id.startsWith('local:') && !e.id.startsWith('spotify:') && !e.id.startsWith('demo:')) { out[i] = await api.track(e.id); return; }
    } catch { /* fall through to a search */ }
    if (e.id?.startsWith('spotify:')) { skipped++; return; }
    if (!e.title) return;
    try {
      const r = await api.search(`${e.artist ? e.artist + ' ' : ''}${e.title}`.slice(0, 150), { playable: true });
      const want = normalize(e.title);
      out[i] = r.items.find((t) => storable(t) && normalize(t.title) === want) ?? null;
    } catch { /* counts as missed */ }
  };
  await Promise.all(Array.from({ length: 3 }, async () => { while (next < entries.length) { const i = next++; await one(i); onProgress?.(++done, entries.length); } }));
  out.forEach((t, i) => { if (!t && !(entries[i]!.id?.startsWith('spotify:'))) missed.push(`${entries[i]!.artist ? entries[i]!.artist + ' - ' : ''}${entries[i]!.title || entries[i]!.id}`); });
  return { tracks: out.filter((t): t is Track => !!t && storable(t)), missed, skipped };
}

export interface Plan { likes: Array<{ track: Track; dup: boolean }>; albums: Array<{ id: string; title: string; dup: boolean }>; playlists: Array<{ id: number; name: string; count: number; dup: boolean }> }
/** What moving this device's library into the account would do, with duplicates marked so the person can review it first. */
export function planMigration(account: { likeIds: Set<string>; albumIds: Set<string>; playlistNames: string[] }): Plan {
  const d = guest.snapshot();
  return {
    likes: d.likes.map((track) => ({ track, dup: account.likeIds.has(track.id) })),
    albums: d.albums.map((a) => ({ id: a.id, title: a.title, dup: account.albumIds.has(a.id) })),
    playlists: d.playlists.map((p) => ({ id: p.id, name: p.name, count: p.items.length, dup: account.playlistNames.some((n) => n.toLowerCase() === p.name.toLowerCase()) })),
  };
}
/** Copy the chosen items to the account, then remove exactly those from the device. Returns what failed. */
export async function migrate(sel: { likes: string[]; albums: string[]; playlists: number[] }): Promise<{ moved: number; failed: string[] }> {
  const d = guest.snapshot(), failed: string[] = []; let moved = 0;
  for (const t of d.likes.filter((x) => sel.likes.includes(x.id))) { try { await serverApi.like(t); await guest.unlike(t.id); moved++; } catch { failed.push(t.title); } }
  for (const a of d.albums.filter((x) => sel.albums.includes(x.id))) { try { await serverApi.saveAlbum(a); await guest.unsaveAlbum(a.id); moved++; } catch { failed.push(a.title); } }
  for (const p of d.playlists.filter((x) => sel.playlists.includes(x.id))) {
    try {
      const np = await serverApi.createPlaylist(p.name);
      for (const it of p.items) await serverApi.addToPlaylist(np.id, it.track);
      await guest.deletePlaylist(p.id); moved++;
    } catch { failed.push(p.name); }
  }
  return { moved, failed };
}

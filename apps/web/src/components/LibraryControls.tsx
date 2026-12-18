import type { Album, Track } from '@freq/shared';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { create } from 'zustand';
import { useLibrary } from '../library';
import { useSession } from '../session';

const useSignedIn = () => useSession((s) => !!s.user);

/** Heart toggle. Signed-out users are sent to sign in rather than silently ignored. */
/** `current`: the button in the player bar, labelled apart from the same track's row button so each name stays unique. */
export function LikeButton({ track, current = false }: { track: Track; current?: boolean }) {
  const nav = useNavigate(), signedIn = useSignedIn(), liked = useLibrary((s) => s.likeIds.has(track.id)), toggle = useLibrary((s) => s.toggleLike);
  if (track.provider === 'local') return null;   // local files aren't part of the synced library
  return (
    <button onClick={() => (signedIn ? void toggle(track) : nav('/login'))} aria-pressed={liked} aria-label={current ? (liked ? 'Unlike the current track' : 'Like the current track') : liked ? `Remove ${track.title} from liked songs` : `Like ${track.title}`}
      className={`rounded px-1.5 py-1 hover:text-ink focus:opacity-100 ${liked ? 'text-accent-ink' : 'text-dim [@media(hover:hover)]:opacity-0 group-hover:opacity-100'}`}>{liked ? '♥' : '♡'}</button>
  );
}

export function SaveAlbumButton({ album }: { album: Omit<Album, 'tracks'> }) {
  const nav = useNavigate(), signedIn = useSignedIn(), saved = useLibrary((s) => s.albumIds.has(album.id)), toggle = useLibrary((s) => s.toggleAlbum);
  return (
    <button onClick={() => (signedIn ? void toggle(album) : nav('/login'))} aria-pressed={saved} className="inline-flex h-11 items-center rounded-lg border border-field px-4 hover:bg-raised">{saved ? '✓ In your library' : '＋ Save album'}</button>
  );
}

export const usePicker = create<{ track: Track | null; open(t: Track): void; close(): void }>((set) => ({ track: null, open: (track) => set({ track }), close: () => set({ track: null }) }));

export function AddToPlaylistButton({ track }: { track: Track }) {
  const nav = useNavigate(), signedIn = useSignedIn(), open = usePicker((s) => s.open);
  if (track.provider === 'local') return null;
  return <button onClick={() => (signedIn ? open(track) : nav('/login'))} aria-haspopup="dialog" aria-label={`Add ${track.title} to a playlist`} className="rounded px-1.5 py-1 text-dim [@media(hover:hover)]:opacity-0 hover:text-ink focus:opacity-100 group-hover:opacity-100">☰＋</button>;
}

/** One shared modal for "add to playlist" (mounted once in the shell). */
export function PlaylistPicker() {
  const track = usePicker((s) => s.track), close = usePicker((s) => s.close);
  const playlists = useLibrary((s) => s.playlists), add = useLibrary((s) => s.addToPlaylist), create = useLibrary((s) => s.createPlaylist);
  const [name, setName] = useState(''), [done, setDone] = useState<string | null>(null), ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (track) ref.current?.focus(); }, [track]);
  if (!track) return null;
  const finish = (n: string) => { setDone(n); setTimeout(() => { setDone(null); close(); }, 900); };
  return (
    <div role="dialog" aria-modal="true" aria-label={`Add ${track.title} to a playlist`} className="fixed inset-0 z-50 grid place-items-center bg-scrim p-4" onClick={close} onKeyDown={(e) => e.key === 'Escape' && close()}>
      <div className="w-full max-w-sm rounded-xl border border-line bg-surface p-5" onClick={(e) => e.stopPropagation()}>
        <h2 className="mb-1 font-semibold">Add to playlist</h2><p className="mb-3 truncate text-sm text-dim">{track.title}</p>
        {done ? <p role="status" className="py-6 text-center text-accent-ink">Added to {done}</p> : <>
          <ul className="mb-3 max-h-56 space-y-1 overflow-y-auto">
            {playlists.map((p) => <li key={p.id}><button onClick={async () => { if (await add(p.id, track)) finish(p.name); else close(); }} className="w-full rounded-lg px-3 py-2 text-left hover:bg-raised">{p.name} <span className="text-xs text-dim">· {p.trackCount}</span></button></li>)}
            {!playlists.length && <li className="px-3 py-2 text-sm text-dim">No playlists yet — create one below.</li>}
          </ul>
          <form className="flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (!name.trim()) return; const p = await create(name); if (p && (await add(p.id, track))) finish(p.name); else close(); }}>
            <input ref={ref} value={name} onChange={(e) => setName(e.target.value)} maxLength={100} placeholder="New playlist name" aria-label="New playlist name" className="min-w-0 flex-1 rounded-lg border border-line bg-bg px-3 py-2" />
            <button className="rounded-lg bg-accent px-3 font-semibold text-on-accent disabled:opacity-40" disabled={!name.trim()}>Create</button>
          </form>
        </>}
        <button onClick={close} className="mt-3 w-full rounded-lg bg-raised py-2">Cancel</button>
      </div>
    </div>
  );
}

/** Library errors (failed like, failed load) are shown, never swallowed. */
export function LibraryToast() {
  const error = useLibrary((s) => s.error), clear = useLibrary((s) => s.clearError);
  if (!error) return null;
  return <div role="alert" className="fixed right-4 top-4 z-50 flex max-w-sm items-start gap-3 rounded-lg border border-red-400/40 bg-surface px-4 py-3 text-sm text-red-200 shadow-lg"><p>{error}</p><button onClick={clear} aria-label="Dismiss error" className="text-dim hover:text-ink">✕</button></div>;
}

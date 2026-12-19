import { parsePlaylistFile } from '@freq/shared';
import { useRef, useState } from 'react';
import { count as lyricCount, forgetAll as forgetLyrics } from '../local/associations';
import { useLibrary } from '../library';
import { clearAll, exportJson, isEmpty } from '../guest/store';
import { download, resolveEntries } from '../guest/transfer';
import { useSession } from '../session';

const btn = 'inline-flex h-9 items-center rounded-lg border border-field px-3 text-sm hover:bg-hover disabled:opacity-40';

/** Where your library lives, how to take it with you (export), bring playlists in (import), and erase what's on this device. */
export function LibraryData() {
  const user = useSession((s) => s.user), lib = useLibrary(), file = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<string | null>(null), [busy, setBusy] = useState(false), [lyrics, setLyrics] = useState(lyricCount());
  const onDevice = !user;

  const importFile = async (f: File) => {
    setBusy(true); setMsg(null);
    try {
      if (f.size > 2_000_000) throw new Error('That file is too large to be a playlist.');
      const parsed = parsePlaylistFile(f.name, await f.text());
      if (!parsed.entries.length) throw new Error('No tracks found in that file.');
      const r = await resolveEntries(parsed.entries.slice(0, 300), (d, t) => setMsg(`Matching tracks… ${d}/${t}`));
      if (!r.tracks.length) throw new Error('None of those tracks could be matched to a playable source.');
      const p = await lib.createPlaylist(parsed.name || f.name.replace(/\.[^.]+$/, ''));
      if (!p) throw new Error('Couldn’t create the playlist.');
      for (const t of r.tracks) await lib.addToPlaylist(p.id, t);
      setMsg(`Imported “${p.name}”: ${r.tracks.length} track${r.tracks.length === 1 ? '' : 's'} added${r.missed.length ? `; ${r.missed.length} couldn’t be matched (${r.missed.slice(0, 3).join(', ')}${r.missed.length > 3 ? '…' : ''})` : ''}${r.skipped ? `; ${r.skipped} Spotify track${r.skipped > 1 ? 's were' : ' was'} skipped` : ''}.`);
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); if (file.current) file.current.value = ''; }
  };

  return (
    <section id="data" aria-label="Your data" className="mt-12 max-w-2xl rounded-xl border border-line bg-surface p-4">
      <h2 className="text-lg font-semibold">Your data</h2>
      {onDevice ? (
        <p className="mt-1 text-sm text-dim" data-testid="storage-note">You aren’t signed in, so your liked songs, playlists, saved albums and recently played list are kept <strong className="font-medium text-ink">only in this browser, on this device</strong>. Nothing is sent to Freq’s servers. Clearing site data or switching browsers loses them, so export a copy if they matter. Sign in with Spotify to keep them in an account instead.</p>
      ) : (
        <p className="mt-1 text-sm text-dim" data-testid="storage-note">You’re signed in, so your library is stored in your Freq account on Freq’s server. Spotify tracks are saved only as ids; their details are fetched from Spotify when needed. Music files and lyrics you add under Local files never leave this browser.</p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <button className={btn} disabled={busy} onClick={() => file.current?.click()}>Import a playlist (.m3u8, .m3u, .json)</button>
        <input ref={file} type="file" accept=".m3u,.m3u8,.json,application/json,audio/x-mpegurl" className="sr-only" aria-label="Playlist file" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importFile(f); }} />
        {onDevice && <button className={btn} disabled={isEmpty()} onClick={() => download('freq-library.json', 'application/json', exportJson())}>Export my data</button>}
        {onDevice && <button className={btn} disabled={isEmpty()} onClick={() => { if (confirm('Delete your liked songs, playlists, saved albums and history from this device? This can’t be undone.')) { clearAll(); void useLibrary.getState().load(); setMsg('Everything stored on this device was deleted.'); } }}>Delete everything on this device</button>}
        <button className={btn} disabled={!lyrics} onClick={() => { forgetLyrics(); setLyrics(0); setMsg('Remembered lyric files were forgotten.'); }}>Forget remembered lyric files{lyrics ? ` (${lyrics})` : ''}</button>
      </div>
      <p role="status" className="mt-2 text-sm">{msg}</p>
      <p className="mt-1 text-xs text-dim">Playlist files list titles and ids, never audio. Spotify tracks are left out of exports and imports.</p>
    </section>
  );
}

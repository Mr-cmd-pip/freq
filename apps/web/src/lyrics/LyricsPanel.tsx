import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { api, asset } from '../api';
import { MobileControls } from '../components/MiniPlayer';
import { useAsync } from '../hooks';
import { useLocal } from '../local/store';
import { currentTrack, usePlayer } from '../player/store';
import { useUi } from '../player/ui';
import { dominantColors } from './palette';
import { LyricsView } from './LyricsView';

const KEY = (id: string) => `freq:ly-offset:${id}`;
const clamp = (v: number) => Math.round(Math.min(5, Math.max(-5, v)) * 10) / 10;

/** Per-track lyric offset in seconds (+ = lyrics appear earlier), persisted. */
function useOffset(id: string | undefined) {
  const [state, set] = useState<{ id?: string; v: number }>({ v: 0 });
  const v = state.id === id ? state.v : Number(id ? localStorage.getItem(KEY(id)) : 0) || 0;
  const update = (next: number) => { if (!id) return; const c = clamp(next); localStorage.setItem(KEY(id), String(c)); set({ id, v: c }); };
  return [v, update] as const;
}

function ArtBackdrop({ url, seed }: { url?: string; seed: string }) {
  const { data } = useAsync(() => dominantColors(asset(url), seed), `pal:${seed}`);
  const [a, b, c] = data ?? ['#222', '#1a1a22', '#151520'];
  return (
    <AnimatePresence>
      <motion.div key={seed + (data ? 'x' : '')} className="ly-backdrop" aria-hidden initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 1.2 }}>
        <i style={{ '--c': a, left: '-30%', top: '-20%' } as React.CSSProperties} /><i style={{ '--c': b, right: '-35%', top: '20%', animationDelay: '-9s' } as React.CSSProperties} /><i style={{ '--c': c, left: '-10%', bottom: '-35%', animationDelay: '-17s' } as React.CSSProperties} />
      </motion.div>
    </AnimatePresence>
  );
}

export function LyricsPanel() {
  const open = useUi((s) => s.lyricsOpen), setOpen = useUi((s) => s.setLyrics);
  const track = usePlayer(currentTrack), seek = usePlayer((s) => s.seek);
  const isLocal = track?.provider === 'local', localLy = useLocal((s) => (track ? s.lyrics[track.id] : undefined));
  const remote = useAsync(() => (track && !isLocal ? api.lyrics(track) : Promise.resolve(null)), `ly:${track?.id}`);   // local files never touch the lyrics API
  const data = isLocal ? { lyrics: localLy ?? null, instrumental: false, reportUrl: undefined } : remote.data, error = isLocal ? null : remote.error, loading = !isLocal && remote.loading;
  const [attachErr, setAttachErr] = useState<string | null>(null);
  const [offset, setOffset] = useOffset(track?.id);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen]);
  if (!open) return null;

  const ly = data?.lyrics ?? null, synced = !!ly && ly.type !== 'static';
  return (
    <aside aria-label="Lyrics panel" className="fixed inset-0 z-40 flex flex-col overflow-hidden bg-bg lg:relative lg:z-auto lg:w-[28rem] lg:shrink-0 lg:border-l lg:border-line lg:pb-24">
      {track && <ArtBackdrop url={track.artworkUrl} seed={track.id} />}
      <header className="relative z-10 flex items-start gap-3 px-5 pb-2 pt-4">
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{track?.title ?? 'Lyrics'}</p>
          <p className="truncate text-sm text-white/70">{track?.artists.map((a) => a.name).join(', ')}</p>
          {ly && (
            <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-white/70">
              <span className={`rounded-full px-2 py-0.5 font-medium ${synced ? 'bg-white/90 text-black' : 'border border-white/40'}`}>{synced ? 'Time-synced' : 'Lyrics'}</span>
              <span>Source: {ly.source}</span>
              {ly.syncQuality === 'estimated' && <span title="The source gives line timing only; word timing is estimated from each line's length">· word timing estimated</span>}
            </p>
          )}
        </div>
        <button onClick={() => setOpen(false)} aria-label="Close lyrics" className="rounded-full p-2 text-white/80 hover:bg-white/10">✕</button>
      </header>

      <div className="relative z-10 flex min-h-0 flex-1 flex-col">
        {!track && <p className="px-5 py-10 text-white/70">Play a track to see its lyrics.</p>}
        {track && loading && <p role="status" className="px-5 py-10 text-white/70">Finding lyrics…</p>}
        {track && !loading && error && <p role="alert" className="px-5 py-10 text-amber-200">Couldn’t load lyrics: {error}</p>}
        {track && !loading && !error && !ly && <p role="status" className="px-5 py-10 text-white/70">{isLocal ? 'No lyrics attached to this file yet.' : data?.instrumental ? 'Instrumental — no lyrics.' : 'No lyrics found for this track.'}</p>}
        {track && isLocal && (
          <div className="px-5 pb-4">
            <label className="inline-block cursor-pointer rounded-full border border-white/40 px-3 py-1.5 text-sm hover:bg-white/10 focus-within:outline focus-within:outline-2 focus-within:outline-white">{ly ? 'Replace lyrics file' : 'Add a .lrc / .ttml / .txt file'}
              <input type="file" accept=".lrc,.ttml,.xml,.txt" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) setAttachErr(await useLocal.getState().attach(track.id, f)); }} />
            </label>
            {attachErr && <p role="alert" className="mt-2 text-sm text-amber-200">{attachErr}</p>}
          </div>
        )}
        {ly && <LyricsView key={track!.id} lyrics={ly} offset={offset} onSeek={seek} />}
      </div>

      <footer className="relative z-10 flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-2 text-xs text-white/70">
        {synced && (
          <span className="flex items-center gap-1" role="group" aria-label="Lyrics timing offset">
            Timing
            <button onClick={() => setOffset(offset - 0.1)} aria-label="−0.1s: show lyrics later" className="rounded border border-white/30 px-2 py-0.5 hover:bg-white/10">−0.1s</button>
            <output aria-live="polite" className="w-14 text-center tabular-nums">{offset > 0 ? '+' : ''}{offset.toFixed(1)}s</output>
            <button onClick={() => setOffset(offset + 0.1)} aria-label="+0.1s: show lyrics earlier" className="rounded border border-white/30 px-2 py-0.5 hover:bg-white/10">+0.1s</button>
            {offset !== 0 && <button onClick={() => setOffset(0)} className="underline">reset</button>}
          </span>
        )}
        {track && ly && !isLocal && <a className="ml-auto underline" href={data?.reportUrl ?? '/report'} target="_blank" rel="noreferrer">Report lyrics / DMCA</a>}
      </footer>
      <MobileControls />
    </aside>
  );
}

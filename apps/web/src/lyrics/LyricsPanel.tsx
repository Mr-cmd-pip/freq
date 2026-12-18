import { useEffect } from 'react';
import { ArtBackdrop } from '../components/ArtBackdrop';
import { MobileControls } from '../components/MiniPlayer';
import { currentTrack, usePlayer } from '../player/store';
import { useUi } from '../player/ui';
import { LyricsContent } from './LyricsContent';

export function LyricsPanel() {
  const open = useUi((s) => s.lyricsOpen), setOpen = useUi((s) => s.setLyrics), setLyricsView = useUi((s) => s.setLyricsView);
  const track = usePlayer(currentTrack);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen]);
  if (!open) return null;
  return (
    <aside data-theme="dark" aria-label="Lyrics panel" className="fixed inset-0 z-40 flex flex-col overflow-hidden bg-bg lg:relative lg:z-auto lg:w-[28rem] lg:shrink-0 lg:border-l lg:border-line lg:pb-24">
      {track && <ArtBackdrop url={track.artworkUrl} seed={track.id} />}
      <header className="relative z-10 flex items-start gap-3 px-5 pb-2 pt-4">
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{track?.title ?? 'Lyrics'}</p>
          <p className="truncate text-sm text-white/70">{track?.artists.map((a) => a.name).join(', ')}</p>
        </div>
        {track && <button onClick={() => setLyricsView(true)} className="rounded-full border border-white/40 px-3 py-1.5 text-sm text-white/90 hover:bg-white/10">Immersive</button>}
        <button onClick={() => setOpen(false)} aria-label="Close lyrics" className="rounded-full p-2 text-white/80 hover:bg-white/10">✕</button>
      </header>
      <LyricsContent track={track} />
      <MobileControls />
    </aside>
  );
}

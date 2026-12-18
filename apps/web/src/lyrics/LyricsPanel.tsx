import { useEffect, useRef } from 'react';
import { LYRICS_W, usePanel } from '../shellStore';
import { ArtBackdrop } from '../components/ArtBackdrop';
import { MobileControls } from '../components/MiniPlayer';
import { currentTrack, usePlayer } from '../player/store';
import { useUi } from '../player/ui';
import { LyricsContent } from './LyricsContent';

export function LyricsPanel() {
  const open = useUi((s) => s.lyricsOpen), setOpen = useUi((s) => s.setLyrics), setLyricsView = useUi((s) => s.setLyricsView);
  const track = usePlayer(currentTrack), width = usePanel((s) => s.width), setWidth = usePanel((s) => s.set), drag = useRef<{ x: number; w: number } | null>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen]);
  if (!open) return null;
  return (
    <aside data-theme="dark" aria-label="Lyrics panel" style={{ '--lw': `${width}px` } as React.CSSProperties} className="fixed inset-0 z-40 flex flex-col overflow-hidden bg-bg lg:relative lg:z-auto lg:w-[var(--lw)] lg:shrink-0 lg:border-l lg:border-line lg:pb-24">
      {/* drag (or arrow keys) to resize; the width is remembered */}
      <div role="separator" aria-orientation="vertical" aria-label="Resize lyrics panel" aria-valuemin={LYRICS_W.min} aria-valuemax={LYRICS_W.max} aria-valuenow={width} tabIndex={0}
        onPointerDown={(e) => { drag.current = { x: e.clientX, w: width }; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { if (drag.current) setWidth(drag.current.w + (drag.current.x - e.clientX)); }}
        onPointerUp={() => { drag.current = null; }}
        onKeyDown={(e) => { if (e.key === 'ArrowLeft') { e.preventDefault(); setWidth(width + 16); } else if (e.key === 'ArrowRight') { e.preventDefault(); setWidth(width - 16); } else if (e.key === 'Home') setWidth(LYRICS_W.def); }}
        className="absolute inset-y-0 left-0 z-20 hidden w-2 cursor-col-resize touch-none hover:bg-white/10 focus-visible:bg-white/20 lg:block" />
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

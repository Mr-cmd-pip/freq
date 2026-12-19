import { motion } from 'framer-motion';
import { Maximize2, MicVocal, ListMusic } from 'lucide-react';
import { useArtworkColors } from './ArtBackdrop';
import { LikeButton } from './LibraryControls';
import { Availability, Btn, PlayPause, Seek, Transport, Volume } from './PlaybackControls';
import { QueuePanel } from './QueuePanel';
import { IconNext, IconPrev } from './icons';
import { currentTrack, usePlayer } from '../player/store';
import { useShell } from '../shellStore';
import { useUi } from '../player/ui';
import { Art, ArtistLinks } from './ui';

export { Btn, Seek };

/** Transport controls shown inside the full-screen lyrics view on small screens (the mini-player is hidden beneath it). */
export function MobileControls() {
  const prev = usePlayer((s) => s.prev), next = usePlayer((s) => s.next);
  return (
    <div className="relative z-10 border-t border-line px-5 pb-5 pt-3 lg:hidden">
      <Seek />
      <div className="mt-1 flex items-center justify-center gap-2">
        <Btn label="Previous track" onClick={prev}><IconPrev /></Btn>
        <PlayPause size={48} labels={['Resume playback', 'Pause playback']} />
        <Btn label="Next track" onClick={() => next()}><IconNext /></Btn>
      </div>
    </div>
  );
}

export function MiniPlayer() {
  const t = usePlayer(currentTrack), notice = usePlayer((s) => s.notice), status = usePlayer((s) => s.status), retry = usePlayer((s) => s.retry), collapsed = useShell((x) => x.collapsed);
  const lyricsOpen = useUi((x) => x.lyricsOpen), toggleLyrics = useUi((x) => x.toggleLyrics), expanded = useUi((x) => x.expanded), setExpanded = useUi((x) => x.setExpanded);
  const queueOpen = useUi((x) => x.queueOpen), toggleQueue = useUi((x) => x.toggleQueue), setQueueOpen = useUi((x) => x.setQueueOpen);
  const [ca, cb] = useArtworkColors(t?.artworkUrl, t?.id ?? '', t?.id);
  if (!t) return null;
  return (
    <>
      <footer aria-label="Player" style={{ '--sb': `${collapsed ? 72 : 248}px` } as React.CSSProperties} className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-30 border-t border-line bg-surface md:bottom-0 md:left-[var(--sb)] md:transition-[left] md:duration-250">
        <i aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px" style={{ background: `linear-gradient(90deg, transparent, ${ca}, ${cb}, transparent)` }} />
        {notice && <p role="status" className="bg-warn-bg px-4 py-1 text-center text-xs text-warn-ink">{notice}{status === 'error' && <button onClick={retry} className="ml-2 underline">Try again</button>}</p>}
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-3 py-2 md:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_minmax(0,1fr)] md:gap-4">
          {/* left: artwork, title, artist, like, availability */}
          <div className="flex min-w-0 items-center gap-3">
            {expanded ? <div className="size-12 shrink-0" /> : <motion.button layoutId="np-art" onClick={() => setExpanded(true)} aria-label="Expand player" className="shrink-0 rounded-md"><Art url={t.artworkUrl} size={48} /></motion.button>}
            <div className="min-w-0">
              <button onClick={() => setExpanded(true)} className="block max-w-full truncate text-left text-sm font-medium hover:underline">{t.title}</button>
              <p className="truncate text-xs text-dim"><ArtistLinks track={t} /></p>
            </div>
            <span className="hidden shrink-0 items-center gap-1 md:flex"><LikeButton track={t} current /><Availability track={t} /></span>
          </div>
          {/* center: transport + seek (phones: lyrics / play / next, seek below) */}
          <div className="flex flex-col items-center gap-1">
            <div className="flex items-center">
              <Btn label="Lyrics" on={lyricsOpen} active={lyricsOpen} onClick={toggleLyrics} className="md:hidden"><MicVocal size={20} strokeWidth={1.75} aria-hidden /></Btn>
              <Transport full={false} />
            </div>
            <div className="hidden w-full max-w-xl md:block"><Seek /></div>
          </div>
          {/* right: lyrics, queue, volume, full-screen player (tablet and up) */}
          <div className="hidden items-center justify-end gap-1 md:flex">
            <Btn label="Lyrics" on={lyricsOpen} active={lyricsOpen} onClick={toggleLyrics}><MicVocal size={20} strokeWidth={1.75} aria-hidden /></Btn>
            <Btn label="Queue" on={queueOpen} active={queueOpen} onClick={toggleQueue}><ListMusic size={20} strokeWidth={1.75} aria-hidden /></Btn>
            <Volume />
            <Btn label="Open full-screen player" onClick={() => setExpanded(true)}><Maximize2 size={18} strokeWidth={1.75} aria-hidden /></Btn>
          </div>
        </div>
        <div className="px-3 pb-1 md:hidden"><Seek /></div>
      </footer>
      {queueOpen && <QueuePanel variant="popover" onClose={() => setQueueOpen(false)} />}
    </>
  );
}

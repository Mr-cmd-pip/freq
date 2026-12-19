import { lazy, Suspense, useEffect, useState } from 'react';
import { useApplyAppearance } from '../lyrics/appearance';
import { GuestMigration } from './GuestMigration';
import { PanelBoundary } from './PanelBoundary';
import { NavLink, Outlet } from 'react-router-dom';
import { currentTrack, usePlayer } from '../player/store';
import { IconFolder, IconHome, IconInfo, IconLibrary, IconSearch } from './icons';
import { SearchCommand } from './SearchCommand';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import { initMediaSession } from '../player/mediaSession';
import { initShortcuts, SHORTCUTS } from '../player/shortcuts';
import { useSession } from '../session';
import { useUi } from '../player/ui';
import { MiniPlayer } from './MiniPlayer';
import { LibraryToast, PlaylistPicker } from './LibraryControls';

// The full-screen player and lyrics code (parsers, karaoke view) load once a track is playing, not with the first paint.
const NowPlaying = lazy(() => import('./NowPlaying').then((m) => ({ default: m.NowPlaying })));
const LyricsPanel = lazy(() => import('../lyrics/LyricsPanel').then((m) => ({ default: m.LyricsPanel })));

const links = [['/', 'Home', IconHome], ['/search', 'Search', IconSearch], ['/library', 'Library', IconLibrary], ['/local', 'Local files', IconFolder], ['/credits', 'Credits', IconInfo]] as const; // mobile tab bar

export function Shell() {
  useApplyAppearance();
  const playing = usePlayer((p) => p.status === 'playing');
  useEffect(() => { document.documentElement.dataset.playing = String(playing); }, [playing]);   // CSS pauses decorative animation when nothing plays
  const [help, setHelp] = useState(false), [palette, setPalette] = useState(false);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette((o) => !o); } };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => { const on = () => setOnline(true), off = () => setOnline(false); addEventListener('online', on); addEventListener('offline', off); return () => { removeEventListener('online', on); removeEventListener('offline', off); }; }, []);
  useEffect(() => {
    const el = document.getElementById('main'); if (!el) return;
    const set = () => { const w = el.clientWidth; el.dataset.main = w >= 960 ? 'l' : w >= 640 ? 'm' : 's'; };
    set(); const ro = new ResizeObserver(set); ro.observe(el); return () => ro.disconnect();
  }, []);
  const hasTrack = usePlayer((x) => !!currentTrack(x));
  useEffect(() => { initMediaSession(); void useSession.getState().init(); }, []);
  useEffect(() => initShortcuts({ help: () => setHelp((h) => !h), search: () => { if (document.querySelector('#global-search')) document.querySelector<HTMLInputElement>('#global-search')?.focus(); else setPalette(true); }, toggleLyrics: () => { const u = useUi.getState(); if (u.expanded) u.toggleLyricsView(); else u.toggleLyrics(); },
    toggleExpanded: () => { if (currentTrack(usePlayer.getState())) useUi.getState().toggleExpanded(); }, toggleFocus: () => { if (currentTrack(usePlayer.getState())) useUi.getState().toggleFocus(); },
    toggleQueue: () => { if (!currentTrack(usePlayer.getState())) return; const u = useUi.getState(); if (u.expanded) u.toggleQueueView(); else u.toggleQueue(); } }), []);
  return (
    <div className={`flex h-full ${online ? '' : 'pt-8'}`}>
      <Sidebar />
      {!online && <p role="status" className="fixed inset-x-0 top-0 z-50 bg-amber-500 py-1 text-center text-sm font-medium text-black">You’re offline — the app opens, but music, search and lyrics need a connection.</p>}
      <main id="main" className="relative min-w-0 flex-1 overflow-y-auto px-4 pb-[calc(10rem+env(safe-area-inset-bottom))] md:px-8 md:pb-40"><TopBar onHelp={() => setHelp(true)} onSearch={() => setPalette(true)} /><Outlet /></main>
      {hasTrack && <PanelBoundary label="Lyrics"><Suspense fallback={null}><LyricsPanel /></Suspense></PanelBoundary>}
      <PlaylistPicker /><GuestMigration /><LibraryToast />
      <SearchCommand open={palette} onClose={() => setPalette(false)} />
      <MiniPlayer />
      {hasTrack && <PanelBoundary label="The full-screen player"><Suspense fallback={null}><NowPlaying /></Suspense></PanelBoundary>}
      <nav aria-label="Main (mobile)" className="fixed inset-x-0 bottom-0 z-30 flex h-[calc(3.5rem+env(safe-area-inset-bottom))] border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
        {links.map(([to, label, Icon]) => (
          <NavLink key={to} to={to} end className={({ isActive }) => `flex flex-1 flex-col items-center justify-center gap-0.5 text-xs ${isActive ? 'text-accent-ink' : 'text-dim'}`}><Icon size={22} />{label}</NavLink>
        ))}
      </nav>
      {help && (
        <div role="dialog" aria-modal="true" aria-label="Keyboard shortcuts" className="fixed inset-0 z-50 grid place-items-center bg-scrim" onClick={() => setHelp(false)} onKeyDown={(e) => e.key === 'Escape' && setHelp(false)}>
          <div className="w-80 rounded-xl border border-line bg-surface p-5" onClick={(e) => e.stopPropagation()}>
            <h2 className="mb-3 font-semibold">Keyboard shortcuts</h2>
            <dl className="space-y-1 text-sm">{SHORTCUTS.map(([k, d]) => <div key={k} className="flex justify-between"><dt><kbd className="rounded border border-line px-1.5">{k}</kbd></dt><dd className="text-dim">{d}</dd></div>)}</dl>
            <button autoFocus onClick={() => setHelp(false)} className="mt-4 w-full rounded-lg bg-raised py-2">Close</button>
          </div>
        </div>
      )}
    </div>
  );
}

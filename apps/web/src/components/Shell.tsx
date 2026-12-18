import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { currentTrack, usePlayer } from '../player/store';
import { IconFolder, IconHome, IconInfo, IconLibrary, IconSearch } from './icons';
import { Logo } from './Logo';
import { NowPlaying } from './NowPlaying';
import { initMediaSession } from '../player/mediaSession';
import { initShortcuts, SHORTCUTS } from '../player/shortcuts';
import { LyricsPanel } from '../lyrics/LyricsPanel';
import { useUi } from '../player/ui';
import { MiniPlayer } from './MiniPlayer';
import { LibraryToast, PlaylistPicker } from './LibraryControls';
import { useSession } from '../session';

const links = [['/', 'Home', IconHome], ['/search', 'Search', IconSearch], ['/library', 'Library', IconLibrary], ['/local', 'Local files', IconFolder], ['/credits', 'Credits', IconInfo]] as const;

export function Shell() {
  const nav = useNavigate();
  const [help, setHelp] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => { const on = () => setOnline(true), off = () => setOnline(false); addEventListener('online', on); addEventListener('offline', off); return () => { removeEventListener('online', on); removeEventListener('offline', off); }; }, []);
  const user = useSession((s) => s.user), ready = useSession((s) => s.ready);
  useEffect(() => { initMediaSession(); void useSession.getState().init(); }, []);
  useEffect(() => initShortcuts({ help: () => setHelp((h) => !h), toggleLyrics: () => { const u = useUi.getState(); if (u.expanded) u.toggleLyricsView(); else u.toggleLyrics(); },
    toggleExpanded: () => { if (currentTrack(usePlayer.getState())) useUi.getState().toggleExpanded(); }, toggleFocus: () => { if (currentTrack(usePlayer.getState())) useUi.getState().toggleFocus(); } }), []);
  return (
    <div className={`flex h-full ${online ? '' : 'pt-8'}`}>
      <nav aria-label="Main" className="hidden w-60 shrink-0 flex-col gap-1 border-r border-line bg-surface p-4 md:flex">
        <button onClick={() => nav('/')} className="mb-6 text-left" aria-label="Freq — home"><Logo /></button>
        {links.map(([to, label, Icon]) => (
          <NavLink key={to} to={to} end className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2 ${isActive ? 'bg-raised text-ink' : 'text-dim hover:text-ink'}`}><Icon />{label}</NavLink>
        ))}
        <div className="mt-auto">{ready && (user
          ? <NavLink to="/library" className="mb-1 block truncate rounded-lg px-3 py-2 text-sm text-dim hover:text-ink" aria-label={`Account: ${user.displayName}`}>● {user.displayName}</NavLink>
          : <NavLink to="/login" className="mb-1 block rounded-lg px-3 py-2 text-sm text-accent hover:underline">Sign in</NavLink>)}</div>
        <button onClick={() => setHelp(true)} className=" rounded-lg px-3 py-2 text-left text-sm text-dim hover:text-ink">Keyboard shortcuts <kbd className="ml-1 rounded border border-line px-1">?</kbd></button>
      </nav>
      {!online && <p role="status" className="fixed inset-x-0 top-0 z-50 bg-amber-500 py-1 text-center text-sm font-medium text-black">You’re offline — the app opens, but music, search and lyrics need a connection.</p>}
      <main id="main" className="min-w-0 flex-1 overflow-y-auto px-4 pb-40 pt-6 md:px-8"><Outlet /></main>
      <LyricsPanel />
      <PlaylistPicker /><LibraryToast />
      <MiniPlayer />
      <NowPlaying />
      <nav aria-label="Main (mobile)" className="fixed inset-x-0 bottom-0 z-30 flex h-14 border-t border-line bg-surface md:hidden">
        {links.map(([to, label, Icon]) => (
          <NavLink key={to} to={to} end className={({ isActive }) => `flex flex-1 flex-col items-center justify-center gap-0.5 text-xs ${isActive ? 'text-accent' : 'text-dim'}`}><Icon size={22} />{label}</NavLink>
        ))}
      </nav>
      {help && (
        <div role="dialog" aria-modal="true" aria-label="Keyboard shortcuts" className="fixed inset-0 z-50 grid place-items-center bg-black/60" onClick={() => setHelp(false)} onKeyDown={(e) => e.key === 'Escape' && setHelp(false)}>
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

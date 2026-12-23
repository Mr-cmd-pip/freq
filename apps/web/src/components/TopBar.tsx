import { ChartColumn, ChevronLeft, ChevronRight, Keyboard, LogOut, MicVocal, Monitor, Moon, Search, Settings as SettingsIcon, SlidersHorizontal, Sun, User, AudioLines } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useSession } from '../session';
import { useTheme } from '../theme';
import { LogoMark } from './Logo';
import { Menu } from './Menu';
import type { MenuItem } from './Menu';

// History position for back/forward: react-router keeps `idx` in history.state; forward is only possible after going back.
const idx = () => (window.history.state?.idx as number | undefined) ?? 0;

const Round = ({ label, disabled, onClick, children }: { label: string; disabled?: boolean; onClick: () => void; children: React.ReactNode }) => (
  <button aria-label={label} disabled={disabled} onClick={onClick} className="grid size-9 place-items-center rounded-full text-dim hover:bg-hover hover:text-ink disabled:opacity-30 disabled:hover:bg-transparent">{children}</button>
);

export function TopBar({ onHelp, onSearch }: { onHelp: () => void; onSearch: () => void }) {
  const nav = useNavigate(), onSearchPage = useLocation().pathname === '/search', user = useSession((s) => s.user), logout = useSession((s) => s.logout);
  const { pref, set } = useTheme(), [maxIdx, setMax] = useState(0), here = idx();
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const el = document.getElementById('main'); if (!el) return;
    const on = () => setScrolled(el.scrollTop > 8);
    el.addEventListener('scroll', on, { passive: true });
    return () => el.removeEventListener('scroll', on);
  }, []);
  if (here > maxIdx) setMax(here); // derived during render: forward becomes possible only after we've been further ahead
  const phone = matchMedia('(max-width: 767px)').matches;
  const pages: MenuItem[] = ([['/experience', 'Lyrics demo', MicVocal], ['/studio', 'Studio', SlidersHorizontal], ['/insights', 'Insights', ChartColumn], ['/replay', 'Replay', AudioLines]] as const)
    .map(([to, label, Icon]) => ({ label, icon: <Icon size={16} aria-hidden />, onSelect: () => nav(to) }));
  const items: MenuItem[] = [
    ...(user ? [{ label: user.displayName, onSelect: () => nav('/library'), icon: <User size={16} aria-hidden />, hint: 'Your library' } as MenuItem, 'separator' as const] : [{ label: 'Sign in', onSelect: () => nav('/login'), icon: <User size={16} aria-hidden /> } as MenuItem, 'separator' as const]),
    ...(phone ? [...pages, 'separator' as const] : []),
    { label: 'Settings', icon: <SettingsIcon size={16} aria-hidden />, onSelect: () => nav('/settings') },
    'separator',
    { label: 'Dark theme', icon: <Moon size={16} aria-hidden />, checked: pref === 'dark', onSelect: () => set('dark') },
    { label: 'Light theme', icon: <Sun size={16} aria-hidden />, checked: pref === 'light', onSelect: () => set('light') },
    { label: 'Match system', icon: <Monitor size={16} aria-hidden />, checked: pref === 'system', onSelect: () => set('system') },
    'separator',
    { label: 'Keyboard shortcuts', icon: <Keyboard size={16} aria-hidden />, onSelect: onHelp },
    ...(user ? ['separator' as const, { label: 'Sign out', icon: <LogOut size={16} aria-hidden />, onSelect: () => { void logout().then(() => nav('/')); } } as MenuItem] : []),
  ];
  return (
    <header className={`sticky top-0 z-20 has-[[role=menu]]:z-40 -mx-4 flex h-14 items-center gap-2 px-4 transition-colors duration-150 md:-mx-8 md:px-8 ${scrolled ? 'border-b border-line bg-bg' : 'border-b border-transparent'}`}>
      <Link to="/" aria-label="Freq — home" className="mr-1 text-accent-ink md:hidden"><LogoMark size={24} /></Link>
      <div className="hidden items-center gap-1 md:flex">
        <Round label="Back" disabled={here <= 0} onClick={() => nav(-1)}><ChevronLeft size={20} aria-hidden /></Round>
        <Round label="Forward" disabled={here >= maxIdx} onClick={() => nav(1)}><ChevronRight size={20} aria-hidden /></Round>
      </div>
      <div className="flex-1" />
      {!onSearchPage && <button onClick={onSearch} aria-haspopup="dialog" className="flex h-9 w-full max-w-xs items-center gap-2 rounded-lg border border-field px-3 text-sm text-dim hover:text-ink md:w-64">
        <Search size={16} aria-hidden /><span className="flex-1 truncate text-left">Search</span><kbd className="hidden rounded border border-line px-1.5 font-mono text-[11px] md:block">{/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl K'}</kbd>
      </button>}
      <Menu label="Account and settings" trigger={user ? <span aria-hidden className="grid size-8 place-items-center rounded-full bg-accent text-sm font-semibold text-on-accent">{user.displayName.slice(0, 1).toUpperCase()}</span> : <User size={20} aria-hidden />} items={items} />
    </header>
  );
}

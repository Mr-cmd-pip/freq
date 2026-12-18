import { motion } from 'framer-motion';
import { ChevronDown, Clock, Heart, PanelLeftClose, PanelLeftOpen, Plus } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useLibrary } from '../library';
import { useSession } from '../session';
import { useShell } from '../shellStore';
import { tween } from '../motion';
import { IconFolder, IconHome, IconInfo, IconLibrary, IconSearch } from './icons';
import { Logo, LogoMark } from './Logo';
import { Tooltip } from './Tooltip';

type Item = { to: string; hash?: string; label: string; icon: React.ReactNode };

function NavItem({ it, collapsed }: { it: Item; collapsed: boolean }) {
  const loc = useLocation();
  const active = loc.pathname === it.to && (it.hash ? loc.hash === it.hash : it.to === '/library' ? !loc.hash : true);
  const link = (
    <Link to={it.hash ? `${it.to}${it.hash}` : it.to} aria-current={active ? 'page' : undefined} className={`relative flex h-10 items-center gap-3 rounded-md px-3 text-sm transition-colors duration-150 ${active ? 'bg-hover text-ink' : 'text-dim hover:bg-hover hover:text-ink'}`}>
      {active && <span aria-hidden className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-accent" />}
      <span className="shrink-0">{it.icon}</span>
      <span className={collapsed ? 'sr-only' : 'truncate'}>{it.label}</span>
    </Link>
  );
  return collapsed ? <Tooltip label={it.label} className="block">{link}</Tooltip> : link;
}

export function Sidebar() {
  const nav = useNavigate(), user = useSession((s) => s.user), ready = useSession((s) => s.ready);
  const { collapsed, toggleCollapsed, playlistsOpen, togglePlaylists } = useShell();
  const playlists = useLibrary((s) => s.playlists), loaded = useLibrary((s) => s.loaded);
  const main: Item[] = [{ to: '/', label: 'Home', icon: <IconHome /> }, { to: '/search', label: 'Search', icon: <IconSearch /> }, { to: '/library', label: 'Your Library', icon: <IconLibrary /> }];
  const mine: Item[] = [{ to: '/library', hash: '#liked', label: 'Liked Songs', icon: <Heart size={20} strokeWidth={1.75} aria-hidden /> }, { to: '/library', hash: '#recent', label: 'Recently Played', icon: <Clock size={20} strokeWidth={1.75} aria-hidden /> }];
  const more: Item[] = [{ to: '/local', label: 'Local files', icon: <IconFolder /> }, { to: '/credits', label: 'Credits', icon: <IconInfo /> }];
  return (
    <motion.nav aria-label="Main" initial={false} animate={{ width: collapsed ? 72 : 248 }} transition={tween('base')} className="relative z-30 hidden shrink-0 flex-col border-r border-line bg-surface md:flex">
      <div className={`flex h-14 shrink-0 items-center ${collapsed ? 'justify-center' : 'justify-between pl-4 pr-2'}`}>
        {!collapsed && <button onClick={() => nav('/')} className="text-left" aria-label="Freq — home"><Logo /></button>}
        <Tooltip label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} side={collapsed ? 'right' : 'bottom-end'}>
          <button onClick={toggleCollapsed} aria-expanded={!collapsed} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} className="grid size-9 place-items-center rounded-md text-dim hover:bg-hover hover:text-ink">
            {collapsed ? <PanelLeftOpen size={20} strokeWidth={1.75} aria-hidden /> : <PanelLeftClose size={20} strokeWidth={1.75} aria-hidden />}
          </button>
        </Tooltip>
      </div>
      {collapsed && <button onClick={() => nav('/')} aria-label="Freq — home" className="mx-auto mb-2 grid size-9 place-items-center text-accent-ink"><LogoMark size={22} /></button>}
      <div className="flex min-h-0 flex-1 flex-col gap-0.5 px-2 pb-2">
        {main.map((it) => <NavItem key={it.label} it={it} collapsed={collapsed} />)}
        {user && <><div aria-hidden className="mx-3 my-2 h-px bg-line" />{mine.map((it) => <NavItem key={it.label} it={it} collapsed={collapsed} />)}</>}
        {user && loaded && !collapsed && (
          <section aria-label="Playlists" className="mt-3">
            <div className="flex items-center justify-between px-3">
              <button onClick={togglePlaylists} aria-expanded={playlistsOpen} className="flex items-center gap-1 font-mono text-[11px] uppercase tracking-[0.14em] text-dim hover:text-ink">
                <ChevronDown size={14} aria-hidden className={`transition-transform duration-150 ${playlistsOpen ? '' : '-rotate-90'}`} />Playlists
              </button>
              <Tooltip label="New playlist" side="bottom"><Link to="/library#new" aria-label="New playlist" className="grid size-6 place-items-center rounded text-dim hover:bg-hover hover:text-ink"><Plus size={16} aria-hidden /></Link></Tooltip>
            </div>
            {playlistsOpen && (playlists.length
              ? <ul className="mt-1 max-h-[40vh] overflow-y-auto">{playlists.map((p) => <li key={p.id}><Link to={`/me/playlist/${p.id}`} className="flex h-9 items-center rounded-md px-3 text-sm text-dim hover:bg-hover hover:text-ink"><span className="truncate">{p.name}</span></Link></li>)}</ul>
              : <p className="px-3 py-2 text-xs text-dim">No playlists yet.</p>)}
          </section>
        )}
        <div className="mt-auto flex flex-col gap-0.5 pt-3">
          <div aria-hidden className="mx-3 mb-1 h-px bg-line" />
          {more.map((it) => <NavItem key={it.label} it={it} collapsed={collapsed} />)}
          {ready && !user && !collapsed && <Link to="/login" className="mt-1 flex h-10 items-center rounded-md px-3 text-sm font-medium text-accent-ink hover:bg-hover">Sign in</Link>}
        </div>
      </div>
    </motion.nav>
  );
}

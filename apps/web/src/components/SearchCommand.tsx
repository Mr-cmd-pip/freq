import type { Album, ArtistCard, Track } from '@freq/shared';
import { AnimatePresence, motion } from 'framer-motion';
import { Clock, CornerDownLeft, Disc3, Music2, Search as SearchIcon, User } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { tween } from '../motion';
import { usePlayer } from '../player/store';
import { GENRES, useRecent } from '../search/recent';
import { Art } from './ui';

type Opt = { id: string; label: string; sub?: string; art?: string; icon?: React.ReactNode; run: () => void; group: string };
type Found = { tracks: Track[]; albums: Array<Omit<Album, 'tracks'>>; artists: ArtistCard[] };
const none: Found = { tracks: [], albums: [], artists: [] };

/** Ctrl/⌘+K command palette: songs, albums and artists in one keyboard-driven list. Combobox pattern (focus stays in the input). */
export function SearchCommand({ open, onClose }: { open: boolean; onClose: () => void }) {
  const nav = useNavigate(), play = usePlayer((s) => s.playTracks), recent = useRecent(), uid = useId();
  const [q, setQ] = useState(''), [active, setActive] = useState(0), [found, setFound] = useState<{ q: string; r: Found; failed?: boolean }>({ q: '', r: none });
  const input = useRef<HTMLInputElement>(null), back = useRef<HTMLElement | null>(null);
  const term = q.trim(), loading = term.length >= 2 && found.q !== term;

  useEffect(() => {
    if (!open) return;
    back.current = document.activeElement as HTMLElement | null;
    input.current?.focus();
    return () => { back.current?.focus?.(); };
  }, [open]);

  useEffect(() => {
    if (!open || term.length < 2) return;
    const ctl = new AbortController(), id = setTimeout(() => {
      Promise.allSettled([api.search(term, {}, ctl.signal), api.searchKind(term, 'album', ctl.signal), api.searchKind(term, 'artist', ctl.signal)]).then(([t, a, r]) => {
        if (ctl.signal.aborted) return;
        setFound({ q: term, r: { tracks: t.status === 'fulfilled' ? t.value.items.slice(0, 5) : [], albums: a.status === 'fulfilled' ? a.value.items.slice(0, 3) : [], artists: r.status === 'fulfilled' ? r.value.items.slice(0, 3) : [] }, failed: [t, a, r].every((x) => x.status === 'rejected') });
      });
    }, 220);
    return () => { clearTimeout(id); ctl.abort(); };
  }, [term, open]);

  const close = () => { setQ(''); setActive(0); onClose(); };
  const go = (path: string) => { if (term.length >= 2) recent.add(term); close(); nav(path); };
  const opts: Opt[] = term.length < 2
    ? [...recent.items.map((r) => ({ id: `r-${r}`, group: 'Recent', label: r, icon: <Clock size={16} aria-hidden />, run: () => setQ(r) })),
       ...GENRES.slice(0, 6).map(([label, gq]) => ({ id: `g-${gq}`, group: 'Browse genres', label, icon: <Music2 size={16} aria-hidden />, run: () => go(`/search?q=${encodeURIComponent(gq)}`) }))]
    : loading ? [] : [
        ...found.r.tracks.map((t, i) => ({ id: `t-${t.id}`, group: 'Songs', label: t.title, sub: t.artists.map((a) => a.name).join(', '), art: t.artworkUrl, run: () => { if (t.playback.kind !== 'none') { recent.add(term); close(); play(found.r.tracks, i); } else go(`/search?q=${encodeURIComponent(term)}`); } })),
        ...found.r.albums.map((a) => ({ id: `a-${a.id}`, group: 'Albums', label: a.title, sub: a.artists.map((x) => x.name).join(', '), art: a.artworkUrl, icon: <Disc3 size={16} aria-hidden />, run: () => go(`/album/${a.id}`) })),
        ...found.r.artists.map((a) => ({ id: `ar-${a.id}`, group: 'Artists', label: a.name, sub: 'Artist', art: a.imageUrl, icon: <User size={16} aria-hidden />, run: () => go(`/artist/${a.id}`) })),
      ];
  const all: Opt[] = term.length >= 2 ? [...opts, { id: 'all', group: '', label: `See all results for “${term}”`, icon: <SearchIcon size={16} aria-hidden />, run: () => go(`/search?q=${encodeURIComponent(term)}`) }] : opts;
  const idx = Math.min(active, Math.max(0, all.length - 1));

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((idx + 1) % all.length); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((idx - 1 + all.length) % all.length); }
    else if (e.key === 'Enter') { e.preventDefault(); all[idx]?.run(); }
    else if (e.key === 'Escape') { e.stopPropagation(); close(); }
    else if (e.key === 'Tab') e.preventDefault(); // focus stays in the field; the list is driven with the arrows
  };
  useEffect(() => { document.getElementById(`${uid}-${idx}`)?.scrollIntoView({ block: 'nearest' }); }, [idx, uid, all.length]);

  let lastGroup = '';
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[60] flex items-start justify-center bg-scrim px-4 pt-[12vh]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={tween('micro')} onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
          <motion.div role="dialog" aria-modal="true" aria-label="Search" initial={{ opacity: 0, scale: 0.97, y: -6 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97 }} transition={tween('micro')} className="w-full max-w-xl overflow-hidden rounded-xl border border-line bg-surface shadow-2xl">
            <div className="flex items-center gap-3 border-b border-line px-4 focus-within:border-accent">
              <SearchIcon size={18} aria-hidden className="text-dim" />
              <input ref={input} value={q} onChange={(e) => { setQ(e.target.value); setActive(0); }} onKeyDown={onKey} role="combobox" aria-expanded aria-controls={`${uid}-list`} aria-activedescendant={all.length ? `${uid}-${idx}` : undefined} aria-autocomplete="list" aria-label="Search songs, albums and artists" placeholder="Search songs, albums, artists…" autoComplete="off" spellCheck={false} style={{ outline: 'none' }} className="h-14 flex-1 bg-transparent placeholder:text-dim" />
              <kbd className="hidden rounded border border-line px-1.5 font-mono text-[11px] text-dim sm:block">Esc</kbd>
            </div>
            <ul id={`${uid}-list`} role="listbox" aria-label="Results" className="max-h-[50vh] overflow-y-auto p-2">
              {loading && <li role="presentation" className="px-3 py-6 text-center text-sm text-dim" aria-live="polite">Searching…</li>}
              {!loading && term.length >= 2 && !opts.length && <li role="presentation" className="px-3 py-3 text-sm text-dim" aria-live="polite">{found.failed ? 'Search is unavailable right now.' : `No matches for “${term}”.`}</li>}
              {all.map((o, i) => {
                const head = o.group !== lastGroup && o.group ? (lastGroup = o.group, <li key={`h-${o.group}`} role="presentation" className="px-3 pb-1 pt-3 font-mono text-[11px] uppercase tracking-[0.14em] text-dim">{o.group}</li>) : null;
                return [head, (
                  <li key={o.id} id={`${uid}-${i}`} role="option" aria-selected={i === idx} onMouseMove={() => setActive(i)} onClick={o.run} className={`flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 ${i === idx ? 'bg-raised' : ''}`}>
                    {o.art !== undefined || o.sub ? <Art url={o.art} size={36} className={o.group === 'Artists' ? '!rounded-full' : ''} /> : <span className="grid size-9 place-items-center text-dim">{o.icon}</span>}
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm">{o.label}</span>{o.sub && <span className="block truncate text-xs text-dim">{o.sub}</span>}</span>
                    {i === idx && <CornerDownLeft size={14} aria-hidden className="text-dim" />}
                  </li>)];
              })}
            </ul>
            <p className="border-t border-line px-4 py-2 text-xs text-dim"><span className="font-mono">↑↓</span> navigate · <span className="font-mono">Enter</span> select · songs play right away</p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

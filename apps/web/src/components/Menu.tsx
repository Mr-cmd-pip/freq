import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';

export type MenuItem = { label: string; onSelect: () => void; icon?: React.ReactNode; checked?: boolean; hint?: string } | 'separator';

/** Dropdown menu: ARIA menu pattern (arrows, Home/End, Escape returns focus, outside click closes). */
export function Menu({ label, trigger, items, align = 'right' }: { label: string; trigger: React.ReactNode; items: MenuItem[]; align?: 'left' | 'right' }) {
  const [open, setOpen] = useState(false), id = useId(), box = useRef<HTMLDivElement>(null), btn = useRef<HTMLButtonElement>(null);
  const [up, setUp] = useState(false);
  // Desktop: open upward when the menu would run past the bottom of the window. Phones use a bottom sheet instead.
  useLayoutEffect(() => {
    if (!open || !box.current || !btn.current) return;
    const r = btn.current.getBoundingClientRect(), h = box.current.offsetHeight;
    setUp(innerWidth >= 640 && r.bottom + h + 16 > innerHeight && r.top > h + 16);
  }, [open]);
  const focusAt = (i: number) => { const els = box.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]'); if (els?.length) els[(i + els.length) % els.length]!.focus(); };
  useEffect(() => {
    if (!open) return;
    focusAt(0);
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);
  const key = (e: React.KeyboardEvent) => {
    const els = [...(box.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? [])], i = els.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); focusAt(i + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); focusAt(i - 1); }
    else if (e.key === 'Home') { e.preventDefault(); focusAt(0); }
    else if (e.key === 'End') { e.preventDefault(); focusAt(-1); }
    else if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); btn.current?.focus(); }
    else if (e.key === 'Tab') setOpen(false);
  };
  return (
    <div className="relative">
      <button ref={btn} aria-label={label} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen((o) => !o)} className="grid size-9 place-items-center rounded-full hover:bg-hover">{trigger}</button>
      {open && <div aria-hidden className="fixed inset-0 z-40 bg-scrim sm:hidden" />}
      {open && (
        <div ref={box} id={id} role="menu" aria-label={label} onKeyDown={key} className={`z-50 border border-line bg-surface p-1.5 shadow-lg max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:max-h-[70vh] max-sm:overflow-y-auto max-sm:rounded-t-2xl max-sm:pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:absolute sm:w-60 sm:rounded-xl ${up ? 'sm:bottom-full sm:mb-2' : 'sm:top-full sm:mt-2'} ${align === 'right' ? 'sm:right-0' : 'sm:left-0'}`}>
          <div aria-hidden className="mx-auto mb-1 mt-0.5 h-1 w-9 rounded-full bg-line sm:hidden" />
          {items.map((it, i) => it === 'separator'
            ? <div key={i} role="separator" className="my-1 h-px bg-line" />
            : <button key={i} role={it.checked === undefined ? 'menuitem' : 'menuitemradio'} aria-checked={it.checked} tabIndex={-1} onClick={() => { setOpen(false); it.onSelect(); }} className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm sm:min-h-0 hover:bg-hover focus:bg-hover focus:outline-none">
                <span className="grid size-4 place-items-center text-dim">{it.icon}</span><span className="flex-1">{it.label}</span>
                {it.checked && <Check size={14} aria-hidden className="text-accent-ink" />}
              </button>)}
        </div>
      )}
    </div>
  );
}

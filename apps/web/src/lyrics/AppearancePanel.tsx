import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { matchPreset, PRESETS, useAppearance, type Appearance, type PresetId } from './appearance';

function Range({ label, value, min, max, step, onChange, fmt }: { label: string; value: number; min: number; max: number; step: number; onChange(v: number): void; fmt(v: number): string }) {
  const id = useId();
  return (
    <div className="flex items-center gap-3">
      <label htmlFor={id} className="w-32 shrink-0 text-sm">{label}</label>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="min-w-0 flex-1 accent-white" />
      <output htmlFor={id} className="w-12 text-right text-xs tabular-nums text-white/70">{fmt(value)}</output>
    </div>
  );
}
function Choice<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: Array<[T, string]>; onChange(v: T): void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex items-center gap-3">
      <span className="w-32 shrink-0 text-sm">{label}</span>
      <div className="flex flex-wrap gap-1.5">{options.map(([v, text]) => (
        <button key={String(v)} role="radio" aria-checked={value === v} onClick={() => onChange(v)}
          className={`rounded-full border px-3 py-1 text-xs ${value === v ? 'border-white bg-white text-black' : 'border-white/30 hover:bg-white/10'}`}>{text}</button>))}
      </div>
    </div>
  );
}

/** Lyrics appearance: presets plus individual controls, saved on this device. `offset` is the per-track timing offset (not part of the preset). */
export function AppearanceButton({ offset, setOffset }: { offset?: number; setOffset?(v: number): void }) {
  const [open, setOpen] = useState(false), [pos, setPos] = useState<{ left: number; bottom: number }>({ left: 8, bottom: 8 }), btn = useRef<HTMLButtonElement>(null), panel = useRef<HTMLDivElement>(null), a = useAppearance();
  const set = (p: Partial<Appearance>) => a.set(p), active = matchPreset(a);
  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector<HTMLElement>('button')?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); btn.current?.focus(); } };
    document.addEventListener('keydown', key, true);
    return () => document.removeEventListener('keydown', key, true);
  }, [open]);
  return (
    <span className="relative">
      <button ref={btn} onClick={() => { const r = btn.current!.getBoundingClientRect(); setPos({ left: Math.max(8, Math.min(r.left, window.innerWidth - 424)), bottom: window.innerHeight - r.top + 8 }); setOpen((o) => !o); }} aria-expanded={open} aria-haspopup="dialog" className="rounded border border-white/30 px-2 py-0.5 hover:bg-white/10">Appearance</button>
      {open && createPortal(
        <div ref={panel} role="dialog" aria-label="Lyrics appearance" data-theme="dark" style={{ left: pos.left, bottom: pos.bottom }} className="fixed z-[70] max-h-[75vh] w-[min(26rem,calc(100vw-1rem))] space-y-3 overflow-y-auto rounded-xl border border-white/20 bg-[#16151f] p-4 text-white shadow-2xl">
          <div role="group" aria-label="Presets" className="flex flex-wrap gap-1.5">
            {(Object.keys(PRESETS) as PresetId[]).map((id) => (
              <button key={id} onClick={() => a.apply(id)} aria-pressed={active === id} title={PRESETS[id].note}
                className={`rounded-full border px-3 py-1 text-xs ${active === id ? 'border-white bg-white text-black' : 'border-white/30 hover:bg-white/10'}`}>{PRESETS[id].label}</button>))}
          </div>
          <Range label="Text size" value={a.fontScale} min={0.8} max={1.6} step={0.05} onChange={(v) => set({ fontScale: v })} fmt={(v) => `${Math.round(v * 100)}%`} />
          <Range label="Inactive lines" value={a.inactiveOpacity} min={0.2} max={0.9} step={0.05} onChange={(v) => set({ inactiveOpacity: v })} fmt={(v) => `${Math.round(v * 100)}%`} />
          <Range label="Blur" value={a.blur} min={0} max={2} step={0.1} onChange={(v) => set({ blur: v })} fmt={(v) => (v === 0 ? 'off' : `${v.toFixed(1)}×`)} />
          <Choice label="Auto-scroll" value={a.autoScroll} onChange={(v) => set({ autoScroll: v })} options={[['follow', 'Follow'], ['hold', 'Hold when I scroll'], ['off', 'Off']]} />
          <Choice label="Background" value={a.background} onChange={(v) => set({ background: v })} options={[[0, 'Still'], [1, 'Gentle'], [2, 'Full']]} />
          <Choice label="Motion" value={a.motion} onChange={(v) => set({ motion: v })} options={[['system', 'Match system'], ['reduce', 'Always calm']]} />
          <Choice label="Alignment" value={a.align} onChange={(v) => set({ align: v })} options={[['start', 'Left / right'], ['center', 'Centered']]} />
          {setOffset && offset !== undefined && (
            <div className="flex items-center gap-3"><span className="w-32 shrink-0 text-sm">Timing (this track)</span>
              <button onClick={() => setOffset(offset - 0.1)} aria-label="Show lyrics 0.1 seconds later" className="rounded border border-white/30 px-2 py-0.5 text-xs hover:bg-white/10">−0.1s</button>
              <output className="w-14 text-center text-xs tabular-nums">{offset > 0 ? '+' : ''}{offset.toFixed(1)}s</output>
              <button onClick={() => setOffset(offset + 0.1)} aria-label="Show lyrics 0.1 seconds earlier" className="rounded border border-white/30 px-2 py-0.5 text-xs hover:bg-white/10">+0.1s</button></div>)}
          <div className="flex justify-between pt-1 text-xs"><span className="text-white/60">Saved on this device.</span><button onClick={a.reset} className="underline">Reset</button></div>
        </div>, document.body)}
    </span>
  );
}

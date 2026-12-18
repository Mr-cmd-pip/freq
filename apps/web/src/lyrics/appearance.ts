import { useEffect } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type AutoScroll = 'follow' | 'hold' | 'off';
export interface Appearance {
  /** Multiplies the lyric font size. */
  fontScale: number;
  /** Opacity of lines that are not being sung (0.2–0.9). */
  inactiveOpacity: number;
  /** Multiplies the blur on upcoming lines (0 = none). */
  blur: number;
  /** follow: scroll along, resume 3 s after you scroll; hold: stay where you scrolled until “Jump to current”; off: never scroll by itself. */
  autoScroll: AutoScroll;
  /** Strength of the animated artwork colour field: 0 = still neutral background. */
  background: 0 | 1 | 2;
  /** `reduce` forces calm motion even if the system doesn't ask for it. */
  motion: 'system' | 'reduce';
  align: 'start' | 'center';
}
export const PRESETS = {
  classic: { label: 'Classic', note: 'Apple-style balance of dimming and blur.', v: { fontScale: 1, inactiveOpacity: 0.4, blur: 1, autoScroll: 'follow', background: 2, motion: 'system', align: 'start' } },
  immersive: { label: 'Immersive', note: 'Larger type, stronger focus on the current line.', v: { fontScale: 1.2, inactiveOpacity: 0.3, blur: 1.3, autoScroll: 'follow', background: 2, motion: 'system', align: 'start' } },
  minimal: { label: 'Minimal', note: 'No blur, still background, quiet.', v: { fontScale: 1, inactiveOpacity: 0.45, blur: 0, autoScroll: 'follow', background: 0, motion: 'system', align: 'start' } },
  karaoke: { label: 'Karaoke', note: 'Centered, big, upcoming lines easy to read.', v: { fontScale: 1.3, inactiveOpacity: 0.6, blur: 0, autoScroll: 'follow', background: 1, motion: 'system', align: 'center' } },
  contrast: { label: 'High contrast', note: 'No blur, inactive lines stay strongly readable, calm motion.', v: { fontScale: 1.15, inactiveOpacity: 0.8, blur: 0, autoScroll: 'follow', background: 0, motion: 'reduce', align: 'start' } },
} as const satisfies Record<string, { label: string; note: string; v: Appearance }>;
export type PresetId = keyof typeof PRESETS;
export const DEFAULTS: Appearance = PRESETS.classic.v;

const clamp = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
/** Anything read from storage is untrusted (older versions, hand edits): coerce each field back into range. */
export function sanitize(v: Partial<Appearance> | undefined): Appearance {
  const o = v ?? {};
  return {
    fontScale: clamp(o.fontScale, 0.8, 1.6, DEFAULTS.fontScale), inactiveOpacity: clamp(o.inactiveOpacity, 0.2, 0.9, DEFAULTS.inactiveOpacity), blur: clamp(o.blur, 0, 2, DEFAULTS.blur),
    autoScroll: o.autoScroll === 'hold' || o.autoScroll === 'off' ? o.autoScroll : 'follow',
    background: o.background === 0 || o.background === 1 ? o.background : 2,
    motion: o.motion === 'reduce' ? 'reduce' : 'system', align: o.align === 'center' ? 'center' : 'start',
  };
}
/** Which preset (if any) the current values equal. */
export const matchPreset = (a: Appearance): PresetId | null => (Object.keys(PRESETS) as PresetId[]).find((k) => (Object.keys(a) as Array<keyof Appearance>).every((f) => PRESETS[k].v[f] === a[f])) ?? null;

interface Store extends Appearance { set(p: Partial<Appearance>): void; apply(id: PresetId): void; reset(): void }
export const useAppearance = create<Store>()(persist((set) => ({
  ...DEFAULTS,
  set: (p) => set((s) => sanitize({ ...s, ...p })),
  apply: (id) => set({ ...PRESETS[id].v }),
  reset: () => set({ ...DEFAULTS }),
}), { name: 'freq.lyrics.appearance', merge: (saved, cur) => ({ ...cur, ...sanitize(saved as Partial<Appearance>) }), partialize: (s) => ({ fontScale: s.fontScale, inactiveOpacity: s.inactiveOpacity, blur: s.blur, autoScroll: s.autoScroll, background: s.background, motion: s.motion, align: s.align }) as never }));

/** CSS variables + data attributes the stylesheet reads. */
export function appearanceStyle(a: Appearance) {
  return { '--ly-scale': a.fontScale, '--ly-dim': a.inactiveOpacity, '--ly-blur': a.blur } as React.CSSProperties;
}

/** Applies the saved appearance to the document: CSS variables for sizes and dimming, data attributes for the discrete choices. Mount once. */
export function useApplyAppearance() {
  const a = useAppearance();
  useEffect(() => {
    const r = document.documentElement;
    r.style.setProperty('--ly-scale', String(a.fontScale)); r.style.setProperty('--ly-dim', String(a.inactiveOpacity)); r.style.setProperty('--ly-blur', String(a.blur));
    r.dataset.bgLevel = String(a.background); r.dataset.align = a.align; r.dataset.calm = String(a.motion === 'reduce');
  }, [a.fontScale, a.inactiveOpacity, a.blur, a.background, a.align, a.motion]);
}


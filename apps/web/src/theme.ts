import { create } from 'zustand';

export type ThemePref = 'dark' | 'light' | 'system';
const KEY = 'freq.theme';
const mq = () => matchMedia('(prefers-color-scheme: light)');
const resolve = (p: ThemePref) => (p === 'system' ? (mq().matches ? 'light' : 'dark') : p);
function apply(p: ThemePref) {
  const t = resolve(p), root = document.documentElement;
  const meta = document.querySelector<HTMLMetaElement>('meta[name=theme-color]');
  root.classList.add('theme-switching'); // briefly cross-fade colors; removed next frame pair
  root.dataset.theme = t;
  if (meta) meta.content = t === 'dark' ? '#101012' : '#f6f6f8';
  setTimeout(() => root.classList.remove('theme-switching'), 260);
}
const read = (): ThemePref => { try { const v = localStorage.getItem(KEY); return v === 'light' || v === 'system' ? v : 'dark'; } catch { return 'dark'; } };

export const useTheme = create<{ pref: ThemePref; set(p: ThemePref): void }>((set) => ({
  pref: read(),
  set(p) { try { localStorage.setItem(KEY, p); } catch { /* private mode: the choice just won't persist */ } set({ pref: p }); apply(p); },
}));
// Follow the OS while the preference is "system".
mq().addEventListener('change', () => { if (useTheme.getState().pref === 'system') apply('system'); });

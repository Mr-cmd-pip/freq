/** One consistent icon set (24px grid, 1.75 stroke, round caps), replacing mixed Unicode glyphs. All decorative: buttons carry their own labels. */
type P = { size?: number; className?: string };
const S = ({ size = 20, className = '', fill = false, children }: P & { fill?: boolean; children: React.ReactNode }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden focusable="false" className={className} fill={fill ? 'currentColor' : 'none'} stroke={fill ? 'none' : 'currentColor'} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">{children}</svg>
);
export const IconHome = (p: P) => <S {...p}><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" /></S>;
export const IconSearch = (p: P) => <S {...p}><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></S>;
export const IconLibrary = (p: P) => <S {...p}><path d="M5 4v16M10 4v16M15.5 5.5l4 14.5" /></S>;
export const IconFolder = (p: P) => <S {...p}><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></S>;
export const IconInfo = (p: P) => <S {...p}><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></S>;
export const IconShuffle = (p: P) => <S {...p}><path d="M3 7h3a4 4 0 0 1 3.2 1.6l5.6 6.8A4 4 0 0 0 18 17h3M3 17h3a4 4 0 0 0 3-1.4M14.8 8.6A4 4 0 0 1 18 7h3M18 4l3 3-3 3M18 14l3 3-3 3" /></S>;
export const IconRepeat = ({ one, ...p }: P & { one?: boolean }) => <S {...p}><path d="M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3" />{one && <path d="M12 10v4M11 11l1-1" />}</S>;
export const IconPrev = (p: P) => <S {...p} fill><path d="M6 5h2v14H6zM20 5.5v13L9.5 12z" /></S>;
export const IconNext = (p: P) => <S {...p} fill><path d="M16 5h2v14h-2zM4 5.5v13L14.5 12z" /></S>;
export const IconPlay = (p: P) => <S {...p} fill><path d="M7 4.5v15L20 12z" /></S>;
export const IconPause = (p: P) => <S {...p} fill><path d="M6 4.5h4v15H6zM14 4.5h4v15h-4z" /></S>;
export const IconLyrics = (p: P) => <S {...p}><path d="M4 5h16v10H9l-5 4z" /><path d="M8 9h8M8 12h5" /></S>;
export const IconQueue = (p: P) => <S {...p}><path d="M4 6h12M4 11h12M4 16h7M17 14v6l4-3z" /></S>;
export const IconChevronDown = (p: P) => <S {...p}><path d="m6 9 6 6 6-6" /></S>;

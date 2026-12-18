import { usePlayer } from './store';

export const SHORTCUTS: Array<[string, string]> = [
  ['Space', 'Play / pause'], ['→ / ←', 'Seek ±5s'], ['Shift + → / ←', 'Next / previous track'], ['↑ / ↓', 'Volume'],
  ['S', 'Shuffle'], ['R', 'Repeat'], ['M', 'Mute'], ['/', 'Focus search'], ['L', 'Toggle lyrics (inside the full-screen player: lyrics view)'], ['E', 'Expand / collapse the player'], ['F', 'Distraction-free mode'], ['?', 'Show shortcuts'],
];

export function initShortcuts(extra: { toggleLyrics?: () => void; toggleExpanded?: () => void; toggleLyricsView?: () => void; toggleFocus?: () => void; help?: () => void } = {}) {
  let preMute = 0.8;
  const onKey = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const t = e.target as HTMLElement | null;
    if (t?.closest('input, textarea, select, [contenteditable="true"]')) return;
    const p = usePlayer.getState();
    switch (e.key) {
      case ' ': if (t?.closest('button, a, [role="slider"], [role="button"]')) return; e.preventDefault(); p.togglePlay(); break;
      case 'ArrowRight': if (e.shiftKey) p.next(); else p.seekBy(5); break;
      case 'ArrowLeft': if (e.shiftKey) p.prev(); else p.seekBy(-5); break;
      case 'ArrowUp': if (t?.closest('[role="slider"]')) return; e.preventDefault(); p.setVolume(Math.min(1, p.volume + 0.05)); break;
      case 'ArrowDown': if (t?.closest('[role="slider"]')) return; e.preventDefault(); p.setVolume(Math.max(0, p.volume - 0.05)); break;
      case 's': p.toggleShuffle(); break;
      case 'r': p.cycleRepeat(); break;
      case 'm': if (p.volume > 0) { preMute = p.volume; p.setVolume(0); } else p.setVolume(preMute); break;
      case '/': e.preventDefault(); document.querySelector<HTMLInputElement>('#global-search')?.focus(); break;
      case 'l': extra.toggleLyrics?.(); break;
      case 'e': extra.toggleExpanded?.(); break;
      case 'f': extra.toggleFocus?.(); break;
      case '?': extra.help?.(); break;
      default: return;
    }
  };
  window.addEventListener('keydown', onKey);
  return () => window.removeEventListener('keydown', onKey);
}

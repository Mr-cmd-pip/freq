import { usePlayer } from './store';

export const SHORTCUTS: Array<[string, string]> = [
  ['Space', 'Play / pause'], ['→ / ←', 'Seek ±5s'], ['Shift + → / ←', 'Next / previous track'], ['↑ / ↓', 'Volume'],
  ['S', 'Shuffle'], ['R', 'Repeat'], ['M', 'Mute'], ['/', 'Search'], ['Ctrl/⌘ + K', 'Search anywhere'], ['L', 'Toggle lyrics (inside the full-screen player: lyrics view)'], ['Q', 'Show / hide the queue'], ['E', 'Expand / collapse the player'], ['F', 'Distraction-free mode'], ['?', 'Show shortcuts'],
];

export function initShortcuts(extra: { toggleLyrics?: () => void; toggleExpanded?: () => void; toggleLyricsView?: () => void; toggleFocus?: () => void; help?: () => void; search?: () => void; toggleQueue?: () => void } = {}) {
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
      case 'm': p.toggleMute(); break;
      case '/': e.preventDefault(); extra.search?.(); break;
      case 'l': extra.toggleLyrics?.(); break;
      case 'e': extra.toggleExpanded?.(); break;
      case 'f': extra.toggleFocus?.(); break;
      case 'q': extra.toggleQueue?.(); break;
      case '?': extra.help?.(); break;
      default: return;
    }
  };
  window.addEventListener('keydown', onKey);
  return () => window.removeEventListener('keydown', onKey);
}

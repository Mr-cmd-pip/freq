import { asset } from '../api';
import { currentTrack, getAdapterTime, usePlayer } from './store';

/** Media keys, lock-screen / notification-shade metadata and position. */
export function initMediaSession() {
  if (!('mediaSession' in navigator)) return;
  const ms = navigator.mediaSession, p = () => usePlayer.getState();
  const handlers: Array<[MediaSessionAction, MediaSessionActionHandler]> = [
    ['play', () => p().togglePlay()], ['pause', () => p().togglePlay()],
    ['previoustrack', () => p().prev()], ['nexttrack', () => p().next()],
    ['seekbackward', (d) => p().seekBy(-(d.seekOffset ?? 10))], ['seekforward', (d) => p().seekBy(d.seekOffset ?? 10)],
    ['seekto', (d) => d.seekTime != null && p().seek(d.seekTime)],
  ];
  for (const [a, h] of handlers) { try { ms.setActionHandler(a, h); } catch { /* action unsupported in this browser */ } }

  let lastId: string | undefined;
  usePlayer.subscribe((s) => {
    const t = currentTrack(s);
    ms.playbackState = s.status === 'playing' ? 'playing' : s.status === 'idle' ? 'none' : 'paused';
    if (t?.id === lastId) return;
    lastId = t?.id;
    ms.metadata = t ? new MediaMetadata({ title: t.title, artist: t.artists.map((a) => a.name).join(', '), album: t.album?.title ?? '',
      artwork: t.artworkUrl ? [{ src: new URL(asset(t.artworkUrl)!, location.href).href, sizes: '512x512' }] : [] }) : null;
  });
  setInterval(() => {
    const s = usePlayer.getState();
    if (s.status !== 'playing' || !s.durationSec) return;
    try { ms.setPositionState({ duration: s.durationSec, position: Math.min(getAdapterTime(), s.durationSec), playbackRate: 1 }); } catch { /* ignore invalid state */ }
  }, 1000);
}

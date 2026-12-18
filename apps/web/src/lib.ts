import type { Playback } from '@freq/shared';

export const fmt = (sec: number) => { const s = Math.max(0, Math.round(sec)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
/** `itunes:123` -> route-safe id. Ids already contain only URL-safe chars. */
export const playbackLabel = (p: Playback) => p.kind === 'full' ? 'Full' : p.kind === 'preview' ? '30s preview' : p.kind === 'spotify' ? 'Spotify' : 'Unavailable';

import { providerPolicy, type Lyrics, type Track } from '@freq/shared';
import { useState } from 'react';
import { api } from '../api';
import { useAsync } from '../hooks';
import { useLocal } from '../local/store';
import { isDemo, loadDemoLyrics } from '../experience/fixture';

const KEY = (id: string) => `freq:ly-offset:${id}`;
const clamp = (v: number) => Math.round(Math.min(5, Math.max(-5, v)) * 10) / 10;

/** Per-track lyric offset in seconds (+ = lyrics appear earlier), persisted. */
export function useOffset(id: string | undefined) {
  const [state, set] = useState<{ id?: string; v: number }>({ v: 0 });
  const v = state.id === id ? state.v : Number(id ? localStorage.getItem(KEY(id)) : 0) || 0;
  const update = (next: number) => { if (!id) return; const c = clamp(next); localStorage.setItem(KEY(id), String(c)); set({ id, v: c }); };
  return [v, update] as const;
}

export interface TrackLyrics { lyrics: Lyrics | null; loading: boolean; error?: string; instrumental: boolean; reportUrl?: string; isLocal: boolean; /** Why lyrics are deliberately not offered for this track (provider policy). No request was made. */ restricted?: string; /** True when the lyrics came from a file the user attached on this device. */ own: boolean; retry: () => void }

const SPOTIFY_NOTE = 'Lyrics are not shown with Spotify tracks: Spotify’s developer policy does not allow combining its content with lyrics from another service.';

/**
 * Lyrics for the current track. Local tracks use the user's own file (never the network). A file the user attached to any other track
 * overrides the network. Providers whose policy forbids lyrics (Spotify) never trigger a request at all.
 */
export function useTrackLyrics(track: Track | undefined): TrackLyrics {
  const isLocal = track?.provider === 'local', own = useLocal((s) => (track ? s.lyrics[track.id] : undefined));
  const restricted = track && !providerPolicy(track.provider).lyrics ? SPOTIFY_NOTE : undefined;
  const demo = useAsync(() => (isDemo(track) ? loadDemoLyrics() : Promise.resolve(null)), `demo:${track?.id}`);
  const remote = useAsync(() => (track && !isLocal && !isDemo(track) && !restricted && !own ? api.lyrics(track) : Promise.resolve(null)), `ly:${track?.id}`);
  if (isDemo(track)) return { lyrics: demo.data ?? null, loading: demo.loading, error: demo.error, instrumental: false, isLocal: false, own: false, retry: demo.retry };
  if (restricted) return { lyrics: null, loading: false, instrumental: false, isLocal, restricted, own: false, retry: remote.retry };
  if (isLocal || own) return { lyrics: own ?? null, loading: false, instrumental: false, isLocal, own: !!own, retry: remote.retry };
  return { lyrics: remote.data?.lyrics ?? null, loading: !!track && remote.loading, error: remote.error, instrumental: !!remote.data?.instrumental, reportUrl: remote.data?.reportUrl, isLocal, own: false, retry: remote.retry, restricted: remote.data?.restricted };
}

import type { Lyrics, Track } from '@freq/shared';
import { useState } from 'react';
import { api } from '../api';
import { useAsync } from '../hooks';
import { useLocal } from '../local/store';

const KEY = (id: string) => `freq:ly-offset:${id}`;
const clamp = (v: number) => Math.round(Math.min(5, Math.max(-5, v)) * 10) / 10;

/** Per-track lyric offset in seconds (+ = lyrics appear earlier), persisted. */
export function useOffset(id: string | undefined) {
  const [state, set] = useState<{ id?: string; v: number }>({ v: 0 });
  const v = state.id === id ? state.v : Number(id ? localStorage.getItem(KEY(id)) : 0) || 0;
  const update = (next: number) => { if (!id) return; const c = clamp(next); localStorage.setItem(KEY(id), String(c)); set({ id, v: c }); };
  return [v, update] as const;
}

export interface TrackLyrics { lyrics: Lyrics | null; loading: boolean; error?: string; instrumental: boolean; reportUrl?: string; isLocal: boolean }

/** Lyrics for the current track: from the user's own file for local tracks (never the network), otherwise from the lyrics API. */
export function useTrackLyrics(track: Track | undefined): TrackLyrics {
  const isLocal = track?.provider === 'local', localLy = useLocal((s) => (track ? s.lyrics[track.id] : undefined));
  const remote = useAsync(() => (track && !isLocal ? api.lyrics(track) : Promise.resolve(null)), `ly:${track?.id}`);
  if (isLocal) return { lyrics: localLy ?? null, loading: false, instrumental: false, isLocal };
  return { lyrics: remote.data?.lyrics ?? null, loading: !!track && remote.loading, error: remote.error, instrumental: !!remote.data?.instrumental, reportUrl: remote.data?.reportUrl, isLocal };
}

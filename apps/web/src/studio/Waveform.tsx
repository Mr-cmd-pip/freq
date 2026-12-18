import { useEffect, useRef, useState } from 'react';

const MAX_BYTES = 80 * 1024 * 1024, BARS = 1600;

/** Peaks (0..1) for the whole file, decoded locally with Web Audio. Resolves to an error string when this browser can't decode it or the file is too big. */
export async function analyse(file: File): Promise<{ peaks: Float32Array } | { error: string }> {
  if (file.size > MAX_BYTES) return { error: 'This file is too large to draw a waveform in the browser. Editing still works.' };
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AC();
    try {
      const buf = await ctx.decodeAudioData(await file.arrayBuffer());
      const ch = buf.getChannelData(0), step = Math.max(1, Math.floor(ch.length / BARS)), peaks = new Float32Array(Math.ceil(ch.length / step));
      for (let i = 0; i < peaks.length; i++) { let m = 0; for (let j = i * step, e = Math.min(ch.length, j + step); j < e; j += Math.max(1, step >> 4)) m = Math.max(m, Math.abs(ch[j]!)); peaks[i] = m; }
      const top = Math.max(...peaks, 0.0001); for (let i = 0; i < peaks.length; i++) peaks[i]! /= top;
      return { peaks };
    } finally { void ctx.close(); }
  } catch { return { error: 'This browser could not decode the audio to draw a waveform. Playback and editing still work.' }; }
}

/** Waveform with line markers and a playhead; click or drag to seek. Falls back to a plain timeline bar. */
export function Waveform({ peaks, duration, time, marks, onSeek }: { peaks?: Float32Array; duration: number; time: number; marks: number[]; onSeek(sec: number): void }) {
  const cv = useRef<HTMLCanvasElement>(null), [w, setW] = useState(800);
  useEffect(() => { const el = cv.current!; const ro = new ResizeObserver(() => setW(el.clientWidth)); ro.observe(el); return () => ro.disconnect(); }, []);
  useEffect(() => {
    const el = cv.current!, dpr = window.devicePixelRatio || 1, h = 96; el.width = w * dpr; el.height = h * dpr;
    const g = el.getContext('2d')!; g.scale(dpr, dpr); g.clearRect(0, 0, w, h);
    const css = getComputedStyle(el), dim = css.getPropertyValue('--faint') || '#777', acc = css.getPropertyValue('--accent') || '#B5A2FF';
    if (peaks) { g.fillStyle = dim; const n = Math.min(peaks.length, w); for (let x = 0; x < n; x++) { const v = peaks[Math.floor((x / n) * peaks.length)]! * (h / 2 - 4); g.fillRect(x * (w / n), h / 2 - v, Math.max(1, w / n - 0.5), Math.max(1, v * 2)); } }
    else { g.fillStyle = dim; g.fillRect(0, h / 2 - 1, w, 2); }
    if (duration) {
      g.fillStyle = acc; g.globalAlpha = 0.55; for (const m of marks) g.fillRect((m / duration) * w, 0, 1, h);
      g.globalAlpha = 1; g.fillRect((time / duration) * w - 1, 0, 2, h);
    }
  }, [peaks, w, duration, time, marks]);
  const seek = (e: React.PointerEvent<HTMLCanvasElement>) => { if (!duration) return; const r = e.currentTarget.getBoundingClientRect(); onSeek(Math.min(duration, Math.max(0, ((e.clientX - r.left) / r.width) * duration))); };
  return <canvas ref={cv} className="h-24 w-full cursor-pointer touch-none rounded-lg bg-surface" role="slider" aria-label="Audio timeline" aria-valuemin={0} aria-valuemax={Math.round(duration)} aria-valuenow={Math.round(time)}
    tabIndex={0} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); seek(e); }} onPointerMove={(e) => { if (e.buttons) seek(e); }}
    onKeyDown={(e) => { if (e.key === 'ArrowLeft') { e.preventDefault(); onSeek(Math.max(0, time - 1)); } if (e.key === 'ArrowRight') { e.preventDefault(); onSeek(Math.min(duration, time + 1)); } }} />;
}

import type { Replay } from '@freq/shared';
import { DISPLAY, SCOPE } from './identity';

export interface ShareOpts {
  format: 'story' | 'square';
  minutes: boolean; artists: boolean; tracks: boolean; genres: boolean; habits: boolean; milestones: boolean;
  /** Titles and artists that come from the listener's own files are left out unless this is on. */
  includeLocal: boolean;
  sample: boolean;
}
export const SIZES = { story: [1080, 1920], square: [1080, 1080] } as const;
export const defaultShare: ShareOpts = { format: 'story', minutes: true, artists: true, tracks: true, genres: true, habits: true, milestones: false, includeLocal: false, sample: false };

const fit = (c: CanvasRenderingContext2D, s: string, w: number) => { if (c.measureText(s).width <= w) return s; while (s.length > 1 && c.measureText(`${s}…`).width > w) s = s.slice(0, -1); return `${s.trimEnd()}…`; };

/** Draws the share image. Only what the options include is drawn; nothing identifies the person. */
export function drawCard(c: CanvasRenderingContext2D, r: Replay, o: ShareOpts, w: number, h: number) {
  const pad = 80, inner = w - pad * 2;
  c.fillStyle = SCOPE.ink; c.fillRect(0, 0, w, h);
  c.strokeStyle = SCOPE.line; c.lineWidth = 2;                                  // graticule
  for (let x = pad; x <= w - pad; x += inner / 8) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); }
  for (let y = pad; y <= h - pad; y += inner / 8) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
  c.textBaseline = 'alphabetic';
  let y = pad + 40;
  c.fillStyle = SCOPE.phosphor; c.font = `600 36px ${DISPLAY}`; c.fillText('FREQ REPLAY', pad, y);
  c.fillStyle = SCOPE.dim; c.font = `400 36px ${DISPLAY}`; const lab = r.period.label; c.fillText(lab, w - pad - c.measureText(lab).width, y);
  y += 40;
  if (o.sample) { c.fillStyle = SCOPE.phosphor; c.fillRect(pad, y, 280, 44); c.fillStyle = SCOPE.ink; c.font = `700 26px ${DISPLAY}`; c.fillText('SAMPLE DATA', pad + 20, y + 31); y += 44; }
  y += 40;

  // the waveform ribbon is the listener's real hour-of-day listening
  const bars = r.hours, max = Math.max(1, ...bars), bw = inner / bars.length, rh = h > 1500 ? 220 : 130;
  c.fillStyle = SCOPE.phosphor;
  bars.forEach((v, i) => { const bh = Math.max(4, (v / max) * rh); c.globalAlpha = v ? 1 : 0.25; c.fillRect(pad + i * bw + 3, y + rh - bh, bw - 6, bh); }); c.globalAlpha = 1;
  y += rh + 70;

  if (o.minutes) {
    c.fillStyle = SCOPE.text; c.font = `700 ${h > 1500 ? 190 : 140}px ${DISPLAY}`; c.fillText(r.minutes.toLocaleString(), pad, y);
    const nw = c.measureText(r.minutes.toLocaleString()).width;
    c.fillStyle = SCOPE.dim; c.font = `400 44px ${DISPLAY}`; c.fillText(`minutes · ${r.plays} plays`, pad + nw + 24, y); y += 90;
  }
  const section = (title: string, rows: string[]) => {
    if (!rows.length || y > h - pad - 160) return;
    c.fillStyle = SCOPE.phosphor; c.font = `600 30px ${DISPLAY}`; c.fillText(title.toUpperCase(), pad, y); y += 24;
    c.fillStyle = SCOPE.text; c.font = `500 46px ${DISPLAY}`;
    rows.forEach((t, i) => { if (y + 66 > h - pad - 60) return; y += 66; c.fillStyle = SCOPE.dim; c.fillText(String(i + 1), pad, y); c.fillStyle = SCOPE.text; c.fillText(fit(c, t, inner - 70), pad + 70, y); });
    y += 70;
  };
  const n = o.format === 'story' ? 5 : 3, local = new Set(r.localArtists);
  if (o.artists) section('Top artists', r.artists.filter((a) => o.includeLocal || !local.has(a.name)).slice(0, n).map((a) => a.name));
  if (o.tracks) section('Top tracks', r.tracks.filter((t) => o.includeLocal || !t.local).slice(0, n).map((t) => t.name));
  if (o.genres && r.genres.length && r.genrePlays >= 3) section('Genres', r.genres.map((g) => g.name[0]!.toUpperCase() + g.name.slice(1)));
  if (o.habits) { c.fillStyle = SCOPE.text; c.font = `600 52px ${DISPLAY}`; if (y < h - pad - 90) { c.fillText(fit(c, r.band.title, inner), pad, y); y += 60; } }
  if (o.milestones && r.milestones[0] && y < h - pad - 90) { c.fillStyle = SCOPE.dim; c.font = `400 38px ${DISPLAY}`; c.fillText(fit(c, r.milestones[0].text, inner), pad, y); }
  c.fillStyle = SCOPE.dim; c.font = `400 26px ${DISPLAY}`; c.fillText(o.sample ? 'Sample data, not real listening' : 'Counted on my device', pad, h - pad + 20);
}

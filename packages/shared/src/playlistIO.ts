import type { Track } from './types';

/** Portable playlist formats. Exports carry references (titles, ids, links), never audio. */
export interface PlaylistEntry { id?: string; title: string; artist?: string; durationSec?: number }
export interface ParsedPlaylist { name?: string; entries: PlaylistEntry[] }

const clean = (s: string) => s.replace(/[\r\n]+/g, ' ').trim();
const artistOf = (t: Track) => t.artists.map((a) => a.name).join(', ');

/** Extended M3U (UTF-8, so .m3u8). `#FREQ-ID` lets Freq find the exact track again; other players ignore unknown `#` lines. The URL line is the track's page, not an audio file. */
export function toM3U8(name: string, tracks: Track[]): string {
  const out = ['#EXTM3U', `#PLAYLIST:${clean(name)}`];
  for (const t of tracks) {
    out.push(`#EXTINF:${Math.round(t.durationMs / 1000)},${clean(`${artistOf(t)} - ${t.title}`)}`, `#FREQ-ID:${t.id}`, t.attribution.url ?? '');
  }
  return out.join('\n') + '\n';
}

export function parseM3U(text: string): ParsedPlaylist {
  const entries: PlaylistEntry[] = [];
  let name: string | undefined, pending: PlaylistEntry | null = null;
  for (const raw of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#PLAYLIST:')) { name = line.slice(10).trim() || name; continue; }
    if (line.startsWith('#EXTINF:')) {
      const m = /^#EXTINF:\s*(-?\d+(?:\.\d+)?)\s*(?:,(.*))?$/.exec(line), label = (m?.[2] ?? '').trim(), i = label.indexOf(' - ');
      pending = { title: i > 0 ? label.slice(i + 3).trim() : label, artist: i > 0 ? label.slice(0, i).trim() : undefined, durationSec: m && Number(m[1]) > 0 ? Number(m[1]) : undefined };
      continue;
    }
    if (line.startsWith('#FREQ-ID:')) { pending = { ...(pending ?? { title: '' }), id: line.slice(9).trim() }; continue; }
    if (line.startsWith('#')) continue;
    // a path or URL line closes the entry; with no EXTINF the file name is the best title we have
    const e = pending ?? { title: decodeURIComponent(line.split(/[\\/]/).pop() ?? line).replace(/\.[A-Za-z0-9]{2,5}$/, '').replace(/[_]+/g, ' ').trim() };
    if (e.title || e.id) entries.push(e);
    pending = null;
  }
  if (pending && (pending.title || pending.id)) entries.push(pending);   // an entry whose URL line was blank/missing
  return { name, entries: entries.slice(0, 2000) };
}

const KIND = 'freq-playlist';
export const toPlaylistJson = (name: string, tracks: Track[]) => JSON.stringify({ app: 'freq', kind: KIND, v: 1, name, exportedAt: new Date().toISOString(), tracks: tracks.map((t) => ({ ...t, alternates: undefined })) }, null, 2);

/** Structured JSON: our own export (full tracks) or a bare array of `{title, artist, id?}`. Throws a readable error if it is neither. */
export function parsePlaylistJson(text: string): ParsedPlaylist {
  let o: unknown; try { o = JSON.parse(text); } catch { throw new Error('That isn’t valid JSON.'); }
  const list = Array.isArray(o) ? o : (o as { tracks?: unknown })?.tracks;
  if (!Array.isArray(list)) throw new Error('No tracks found in that JSON.');
  const entries = list.flatMap((x): PlaylistEntry[] => {
    if (!x || typeof x !== 'object') return [];
    const r = x as Record<string, unknown>, artists = Array.isArray(r.artists) ? (r.artists as Array<{ name?: string }>).map((a) => a?.name).filter(Boolean).join(', ') : undefined;
    const title = typeof r.title === 'string' ? r.title : '', id = typeof r.id === 'string' ? r.id : undefined;
    return title || id ? [{ id, title, artist: (typeof r.artist === 'string' ? r.artist : artists) || undefined, durationSec: typeof r.durationMs === 'number' ? Math.round(r.durationMs / 1000) : undefined }] : [];
  });
  return { name: typeof (o as { name?: unknown })?.name === 'string' ? (o as { name: string }).name : undefined, entries: entries.slice(0, 2000) };
}

export const parsePlaylistFile = (fileName: string, text: string): ParsedPlaylist =>
  /\.json$/i.test(fileName) || text.trimStart().startsWith('{') || text.trimStart().startsWith('[') ? parsePlaylistJson(text) : parseM3U(text);

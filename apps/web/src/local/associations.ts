/**
 * "This lyrics file belongs to that audio file", remembered on this device only. Browsers can't keep a handle to a file on disk, so the key is
 * name + size + last-modified of the audio file: adding the same file again later brings its lyrics back. The lyrics text (not the audio) is stored.
 */
const KEY = 'freq.local.lyrics', CAP_BYTES = 1_500_000, MAX_ENTRIES = 200;
interface Entry { text: string; name: string; at: number }
export const audioKey = (f: { name: string; size: number; lastModified: number }) => `${f.name.toLowerCase()}|${f.size}|${f.lastModified}`;

function load(): Record<string, Entry> { try { const o = JSON.parse(localStorage.getItem(KEY) ?? '{}'); return o && typeof o === 'object' ? o : {}; } catch { return {}; } }
export function remember(key: string, text: string, name: string) {
  try {
    const all = load(); all[key] = { text, name, at: Date.now() };
    const sorted = Object.entries(all).sort((a, b) => b[1].at - a[1].at).slice(0, MAX_ENTRIES);
    let out = Object.fromEntries(sorted), json = JSON.stringify(out);
    while (json.length > CAP_BYTES && sorted.length > 1) { sorted.pop(); out = Object.fromEntries(sorted); json = JSON.stringify(out); }   // oldest go first
    localStorage.setItem(KEY, json);
  } catch { /* storage full or blocked: the association just isn't remembered */ }
}
export const recall = (key: string): Entry | undefined => load()[key];
export const forgetAll = () => { try { localStorage.removeItem(KEY); } catch { /* nothing */ } };
export const count = () => Object.keys(load()).length;

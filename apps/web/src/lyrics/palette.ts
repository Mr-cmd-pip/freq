/** Up to 3 dominant, vivid-but-dark-friendly colors from artwork. Falls back to a hue derived from `seed` if the image can't be read (CORS). */
const CK = 'freq.palettes', CAP = 100;
const readCache = (): Record<string, string[]> => { try { return JSON.parse(localStorage.getItem(CK) ?? '{}'); } catch { return {}; } };
/** Palettes are three colour strings per cover URL, kept on this device (never the image), capped at 100 entries. Callers gate Spotify before reaching here. */
function remember(url: string, colors: string[]) {
  try { const c = readCache(), keys = Object.keys(c); if (keys.length >= CAP) delete c[keys[0]!]; c[url] = colors; localStorage.setItem(CK, JSON.stringify(c)); } catch { /* storage full or blocked: just recompute next time */ }
}
export async function dominantColors(url: string | undefined, seed: string): Promise<string[]> {
  const hit = url ? readCache()[url] : undefined;
  if (hit?.length === 3) return hit;
  try {
    if (!url) throw new Error('no art');
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = url;
    await img.decode();
    const c = document.createElement('canvas'); c.width = c.height = 32;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0, 32, 32);
    const px = ctx.getImageData(0, 0, 32, 32).data; // throws if the canvas is tainted
    const buckets = new Map<number, { w: number; h: number; s: number; l: number }>();
    for (let i = 0; i < px.length; i += 4) {
      const [h, s, l] = rgbToHsl(px[i]!, px[i + 1]!, px[i + 2]!);
      if (l < 0.08 || l > 0.95) continue;
      const key = Math.round(h / 30) % 12, w = 0.2 + s * (1 - Math.abs(l - 0.5));
      const b = buckets.get(key) ?? { w: 0, h: 0, s: 0, l: 0 };
      b.w += w; b.h += h * w; b.s += s * w; b.l += l * w; buckets.set(key, b);
    }
    const top = [...buckets.values()].sort((a, b) => b.w - a.w).slice(0, 3);
    if (!top.length) throw new Error('flat image');
    const out = top.map((b) => `hsl(${Math.round(b.h / b.w)} ${Math.round(Math.max(45, Math.min(85, (b.s / b.w) * 100)))}% ${Math.round(Math.max(32, Math.min(55, (b.l / b.w) * 100)))}%)`);
    remember(url, out); return out;
  } catch {
    let h = 0; for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) % 360;
    return [`hsl(${h} 60% 42%)`, `hsl(${(h + 50) % 360} 55% 38%)`, `hsl(${(h + 300) % 360} 50% 34%)`];
  }
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, s, l];
}

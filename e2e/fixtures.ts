/** A real, decodable mono 8-bit PCM WAV (a quiet tone). */
export function wav(seconds: number, rate = 8000): Buffer {
  const n = seconds * rate, b = Buffer.alloc(44 + n);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40);
  for (let i = 0; i < n; i++) b[44 + i] = 128 + Math.round(20 * Math.sin((i / rate) * 2 * Math.PI * 440));
  return b;
}
export const LRC = '[00:00.50]Hello from my own file\n[00:03.00]Second line of the song\n[00:06.00]Third line';
export const file = (name: string, mimeType: string, buffer: Buffer) => ({ name, mimeType, buffer });


/** Word-timed TTML: every word has its own begin/end. */
export const TTML = `<?xml version="1.0"?>
<tt xmlns="http://www.w3.org/ns/ttml" xmlns:itunes="http://music.apple.com/lyric-ttml-internal" itunes:timing="Word"><body><div>
 <p begin="0.5" end="3.0"><span begin="0.5" end="1.2">Sing</span> <span begin="1.2" end="2.0">every</span> <span begin="2.0" end="3.0">word</span></p>
 <p begin="3.5" end="6.0"><span begin="3.5" end="4.5">Right</span> <span begin="4.5" end="6.0">now</span></p>
</div></body></tt>`;

/** Opens a track row's More menu and picks "Add to playlist…". */
export async function addToPlaylist(page: import('@playwright/test').Page, title: string) {
  await page.getByRole('button', { name: `More options for ${title}` }).click();
  await page.getByRole('menuitem', { name: 'Add to playlist…' }).click();
}

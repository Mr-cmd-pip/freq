/** Original synthesized audio for the offline demo: a slow chord loop. 16 kHz mono 16-bit WAV. */
export function synthWav(seconds: number, seed: number): Uint8Array<ArrayBuffer> {
  const rate = 16000, n = Math.floor(seconds * rate);
  const buf = new Uint8Array(44 + n * 2), v = new DataView(buf.buffer);
  const tag = (o: number, t: string) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  tag(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); tag(8, 'WAVEfmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  tag(36, 'data'); v.setUint32(40, n * 2, true);
  const roots = [220, 261.63, 196, 246.94].map((f) => f * 2 ** (((seed % 5) - 2) / 12));
  for (let i = 0; i < n; i++) {
    const t = i / rate, bar = Math.floor(t / 4), root = roots[bar % roots.length]!, phase = (t % 4) / 4;
    const env = Math.min(1, phase * 20) * (1 - phase * 0.4);
    const s = Math.sin(2 * Math.PI * root * t) + 0.6 * Math.sin(2 * Math.PI * root * 1.5 * t) + 0.4 * Math.sin(2 * Math.PI * root * 2 * t);
    v.setInt16(44 + i * 2, Math.round(s * env * 0.18 * 32767), true);
  }
  return buf;
}

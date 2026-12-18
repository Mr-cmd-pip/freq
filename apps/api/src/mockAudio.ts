/** Original synthesized audio for the offline demo: a slow chord loop. 16 kHz mono 16-bit WAV. */
export function synthWav(seconds: number, seed: number): Buffer {
  const rate = 16000, n = Math.floor(seconds * rate);
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  const roots = [220, 261.63, 196, 246.94].map((f) => f * 2 ** (((seed % 5) - 2) / 12));
  for (let i = 0; i < n; i++) {
    const t = i / rate, bar = Math.floor(t / 4), root = roots[bar % roots.length]!, phase = (t % 4) / 4;
    const env = Math.min(1, phase * 20) * (1 - phase * 0.4);
    const s = Math.sin(2 * Math.PI * root * t) + 0.6 * Math.sin(2 * Math.PI * root * 1.5 * t) + 0.4 * Math.sin(2 * Math.PI * root * 2 * t);
    buf.writeInt16LE(Math.round(s * env * 0.18 * 32767), 44 + i * 2);
  }
  return buf;
}

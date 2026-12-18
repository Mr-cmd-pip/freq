// Regenerates the /experience demo fixtures: `npx vite-node scripts/gen-experience.ts`. Output is deterministic.
import { writeFileSync } from 'node:fs';
import { glassTtml } from '../apps/api/src/lyrics/mock';
import { synthWav } from '../apps/api/src/mockAudio';

const dir = new URL('../apps/web/public/experience/', import.meta.url);
writeFileSync(new URL('glass-hours.wav', dir), synthWav(72, 1));
writeFileSync(new URL('glass-hours.ttml', dir), glassTtml());
console.log('wrote glass-hours.wav, glass-hours.ttml');

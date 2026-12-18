import { AnimatePresence, motion } from 'framer-motion';
import { asset } from '../api';
import { useAsync } from '../hooks';
import { dominantColors } from '../lyrics/palette';

/** Up to three colors from the artwork (a hue derived from `seed` when the image can't be read). */
export function useArtworkColors(url: string | undefined, seed: string): string[] {
  const { data } = useAsync(() => dominantColors(asset(url), seed), `pal:${seed}`);
  return data ?? ['#222', '#1a1a22', '#151520'];
}

/** Slowly drifting, artwork-derived color field. Sits behind content; a dark scrim keeps text legible. Stops moving under prefers-reduced-motion. */
export function ArtBackdrop({ url, seed }: { url?: string; seed: string }) {
  const { data } = useAsync(() => dominantColors(asset(url), seed), `pal:${seed}`);
  const [a, b, c] = data ?? ['#222', '#1a1a22', '#151520'];
  return (
    <AnimatePresence>
      <motion.div key={seed + (data ? 'x' : '')} className="ly-backdrop" aria-hidden initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 1.2 }}>
        <i style={{ '--c': a, left: '-30%', top: '-20%' } as React.CSSProperties} /><i style={{ '--c': b, right: '-35%', top: '20%', animationDelay: '-9s' } as React.CSSProperties} /><i style={{ '--c': c, left: '-10%', bottom: '-35%', animationDelay: '-17s' } as React.CSSProperties} />
      </motion.div>
    </AnimatePresence>
  );
}

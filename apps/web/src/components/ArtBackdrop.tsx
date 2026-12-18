import { AnimatePresence, motion } from 'framer-motion';
import { asset } from '../api';
import { useAsync } from '../hooks';
import { providerPolicy, type ProviderId } from '@freq/shared';
import { dominantColors } from '../lyrics/palette';

/** Freq's own lavender-neutral palette: used wherever a provider's rules forbid effects derived from its artwork (Spotify). */
export const NEUTRAL_PALETTE = ['#2b2542', '#1e1b30', '#16151f'];
/** Whether artwork-derived effects (colour extraction, blur, tint, overlay) are allowed for the item with this id (`provider:...`). */
export const artFxAllowed = (id: string | undefined) => !id || !id.includes(':') || providerPolicy(id.slice(0, id.indexOf(':')) as ProviderId).artEffects;

/** Up to three colors from the artwork (a hue derived from `seed` when the image can't be read). Restricted providers get the neutral palette and their image is never read. */
export function useArtworkColors(url: string | undefined, seed: string, owner: string = seed): string[] {
  const ok = artFxAllowed(owner);
  const { data } = useAsync(() => (ok ? dominantColors(asset(url), seed) : Promise.resolve(NEUTRAL_PALETTE)), `pal:${seed}:${ok}`);
  return data ?? (ok ? ['#222', '#1a1a22', '#151520'] : NEUTRAL_PALETTE);
}

/** Slowly drifting, artwork-derived color field. Sits behind content; a dark scrim keeps text legible. Stops moving under prefers-reduced-motion. */
export function ArtBackdrop({ url, seed }: { url?: string; seed: string }) {
  const data = useArtworkColors(url, seed), [a, b, c] = data;
  return (
    <AnimatePresence>
      <motion.div key={seed} className="ly-backdrop" aria-hidden initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 1.2 }}>
        <i style={{ '--c': a, left: '-30%', top: '-20%' } as React.CSSProperties} /><i style={{ '--c': b, right: '-35%', top: '20%', animationDelay: '-9s' } as React.CSSProperties} /><i style={{ '--c': c, left: '-10%', bottom: '-35%', animationDelay: '-17s' } as React.CSSProperties} />
      </motion.div>
    </AnimatePresence>
  );
}

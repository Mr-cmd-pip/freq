/** One motion vocabulary. Micro-interactions 120-180 ms, standard transitions 200-300 ms, immersive layout 350-500 ms. */
export const dur = { micro: 0.15, base: 0.25, slow: 0.42 } as const;
export const ease = [0.2, 0.8, 0.2, 1] as const;
export const spring = { type: 'spring', stiffness: 380, damping: 34, mass: 0.9 } as const;
export const tween = (d: keyof typeof dur = 'base') => ({ duration: dur[d], ease });

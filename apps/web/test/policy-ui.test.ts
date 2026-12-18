import { describe, expect, it } from 'vitest';
import { artFxAllowed, NEUTRAL_PALETTE } from '../src/components/ArtBackdrop';

describe('artwork effects gate (UI level)', () => {
  it('Spotify content never gets artwork-derived effects; other providers and unknown ids do', () => {
    expect(artFxAllowed('spotify:abc')).toBe(false);
    expect(artFxAllowed('spotify:album:abc')).toBe(false);
    for (const id of ['jamendo:1', 'mock:2', 'local:3', undefined, 'plain-seed']) expect(artFxAllowed(id)).toBe(true);
  });
  it('the neutral palette is Freq lavender-dark, three colours', () => expect(NEUTRAL_PALETTE).toHaveLength(3));
});

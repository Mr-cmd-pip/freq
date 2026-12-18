import { describe, expect, it } from 'vitest';
import { PROVIDER_POLICY, providerPolicy, sameClass, type ProviderId, type Track } from '../src';

const t = (provider: ProviderId, n: number) => ({ id: `${provider}:${n}`, provider }) as unknown as Track;

describe('provider policy table', () => {
  it('Spotify: no lyrics, no artwork effects, never stored, its own queue class', () => {
    expect(providerPolicy('spotify')).toEqual({ lyrics: false, artEffects: false, queueClass: 'spotify', cache: null });
  });
  it('every other provider shares one queue class and allows lyrics', () => {
    for (const [id, p] of Object.entries(PROVIDER_POLICY)) if (id !== 'spotify') { expect(p.queueClass).toBe('other'); expect(p.lyrics).toBe(true); }
  });
  it('no provider may keep a saved copy for more than 60 minutes as a stand-in', () => {
    for (const p of Object.values(PROVIDER_POLICY)) if (p.cache) expect(p.cache.staleMs).toBeLessThanOrEqual(60 * 60_000);
  });
  it('an unknown provider id never crashes, is an ordinary source, and is never cached', () => {
    expect(providerPolicy('x')).toEqual({ lyrics: true, artEffects: true, queueClass: 'other', cache: null });
  });
  it('Audius is never cached', () => expect(providerPolicy('audius').cache).toBeNull());
});

describe('sameClass (queue purity)', () => {
  const mixed = [t('jamendo', 1), t('spotify', 2), t('jamendo', 3), t('spotify', 4)];
  it('starting on Spotify keeps only Spotify tracks and re-bases the start index', () => {
    const r = sameClass(mixed, 3);
    expect(r.items.map((x) => x.id)).toEqual(['spotify:2', 'spotify:4']);
    expect(r).toMatchObject({ start: 1, dropped: 2 });
  });
  it('starting on another source drops the Spotify tracks', () => {
    const r = sameClass(mixed, 2);
    expect(r.items.map((x) => x.id)).toEqual(['jamendo:1', 'jamendo:3']);
    expect(r).toMatchObject({ start: 1, dropped: 2 });
  });
  it('a pure list is untouched; an empty list is safe', () => {
    expect(sameClass([t('jamendo', 1), t('mock', 2)], 1)).toMatchObject({ start: 1, dropped: 0 });
    expect(sameClass([], 0)).toMatchObject({ items: [], dropped: 0 });
  });
});

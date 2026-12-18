import { describe, expect, it } from 'vitest';
import { dedupeTracks, usableCopy, normalize, type Track } from '../src';

const mk = (o: Partial<Track> & { id: string }): Track => ({
  provider: 'itunes', title: 'Song', artists: [{ name: 'Artist' }], durationMs: 200_000,
  playback: { kind: 'preview', url: 'u' }, attribution: { provider: 'itunes', label: 'iTunes' }, ...o,
});

describe('normalize', () => {
  it('strips accents, feat. and remaster suffixes', () => {
    expect(normalize('Beyoncé – Halo (feat. Someone)')).toBe('beyonce halo');
    expect(normalize('Get Lucky - 2013 Remastered Version')).toBe('get lucky');
    expect(normalize('Song [Deluxe Edition]')).toBe('song');
  });
});

describe('dedupeTracks', () => {
  it('merges by ISRC even when titles differ, keeping the best playback as primary', () => {
    const out = dedupeTracks([
      mk({ id: 'itunes:1', isrc: 'USABC1', title: 'A' }),
      mk({ id: 'jamendo:9', provider: 'jamendo', isrc: 'usabc1', title: 'A (Radio)', playback: { kind: 'full', url: 'f' } }),
    ]);
    expect(out).toHaveLength(1);
    expect(out[0]!.id).toBe('jamendo:9');
    expect(out[0]!.alternates?.map((t) => t.id)).toEqual(['itunes:1']);
  });
  it('does not merge different ISRCs even if title/artist/duration match', () => {
    expect(dedupeTracks([mk({ id: 'a', isrc: 'X1' }), mk({ id: 'b', isrc: 'X2' })])).toHaveLength(2);
  });
  it('falls back to title+artist+duration within ±3s', () => {
    const base = mk({ id: 'a', durationMs: 200_000 });
    expect(dedupeTracks([base, mk({ id: 'b', title: 'SONG (feat. X)', durationMs: 202_900 })])).toHaveLength(1);
    expect(dedupeTracks([base, mk({ id: 'c', durationMs: 203_100 })])).toHaveLength(2);
  });
  it('compares durations in ms — a seconds/ms mix-up would never merge', () => {
    expect(dedupeTracks([mk({ id: 'a', durationMs: 230_000 }), mk({ id: 'b', durationMs: 230 })])).toHaveLength(2);
  });
  it('fills a missing ISRC/artwork from the alternates', () => {
    const out = dedupeTracks([
      mk({ id: 'a', playback: { kind: 'full', url: 'f' } }),
      mk({ id: 'b', isrc: 'Z9', artworkUrl: 'art' }),
    ]);
    expect(out[0]).toMatchObject({ id: 'a', isrc: 'Z9', artworkUrl: 'art' });
  });
  it('keeps unrelated tracks and order', () => {
    const out = dedupeTracks([mk({ id: 'a', title: 'One' }), mk({ id: 'b', title: 'Two' })]);
    expect(out.map((t) => t.id)).toEqual(['a', 'b']);
  });
});

describe('usableCopy', () => {
  const mk = (provider: 'spotify' | 'itunes', playback: Track['playback']): Track => ({ id: `${provider}:1`, provider, title: 'Song', durationMs: 200_000, isrc: 'X1', artists: [{ name: 'A' }], playback, attribution: { provider, label: provider } });
  const reason = (t: Track) => (t.playback.kind === 'spotify' ? 'no premium' : t.playback.kind === 'none' ? t.playback.reason : null);
  it('falls back to a preview when the (higher-ranked) Spotify copy is unusable, keeping the Spotify copy as an alternate', () => {
    const [merged] = dedupeTracks([mk('itunes', { kind: 'preview', url: 'u' }), mk('spotify', { kind: 'spotify', uri: 'spotify:track:1' })]);
    expect(merged!.playback.kind).toBe('spotify');                       // dedupe prefers Spotify
    const c = usableCopy(merged!, reason)!;
    expect(c.playback).toEqual({ kind: 'preview', url: 'u' });
    expect(c.alternates!.map((a) => a.provider)).toEqual(['spotify']);
  });
  it('returns the track itself when usable, and null when nothing works', () => {
    const only = mk('spotify', { kind: 'spotify', uri: 'x' });
    expect(usableCopy(mk('itunes', { kind: 'preview', url: 'u' }), reason)!.provider).toBe('itunes');
    expect(usableCopy(only, reason)).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import { availability, dedupeTracks, normalize, sameRecording, versionTags, type Playback, type Track } from '../src';

let n = 0;
const t = (title: string, artist = 'Daft Punk', over: Partial<Track> = {}, playback: Playback = { kind: 'full', url: 'u' }): Track => ({
  id: `p:${++n}`, provider: 'jamendo', title, artists: [{ name: artist }], durationMs: 248_000, playback, attribution: { provider: 'jamendo', label: 'J' }, ...over });

describe('same recording?', () => {
  it('equal ISRCs merge even when titles differ in decoration; different ISRCs never merge', () => {
    expect(sameRecording(t('Get Lucky', 'Daft Punk', { isrc: 'USQX91300809' }), t('Get Lucky (Radio Edit)', 'Daft Punk', { isrc: 'usqx91300809', durationMs: 200_000 }))).toBe(true);
    expect(sameRecording(t('Song', 'A', { isrc: 'AAAAA0000001' }), t('Song', 'A', { isrc: 'AAAAA0000002' }))).toBe(false);
  });
  it.each([
    ['remaster suffix', 'Get Lucky - 2013 Remaster', true], ['remastered in brackets', 'Get Lucky (Remastered 2011)', true], ['featured credit', 'Get Lucky (feat. Pharrell Williams)', true],
    ['mono/stereo', 'Get Lucky - Mono', true], ['accents/case', 'GET LUCKY', true],
    ['live', 'Get Lucky (Live at Coachella)', false], ['live dash form', 'Get Lucky - Live', false], ['remix', 'Get Lucky (Remix)', false], ['remix by name', 'Get Lucky - DJ Foo Remix', false],
    ['acoustic', 'Get Lucky (Acoustic)', false], ['instrumental', 'Get Lucky (Instrumental)', false], ['karaoke', 'Get Lucky (Karaoke Version)', false], ['cover', 'Get Lucky (Cover)', false],
    ['sped up', 'Get Lucky (Sped Up)', false], ['demo', 'Get Lucky (Demo)', false],
  ])('%s', (_n, title, same) => { expect(sameRecording(t('Get Lucky'), t(title))).toBe(same); });
  it('a different artist covering the same title is a different recording', () => { expect(sameRecording(t('Get Lucky'), t('Get Lucky', 'Some Cover Band'))).toBe(false); });
  it('same title and artist but a different length (extended / different take) stays separate', () => { expect(sameRecording(t('Get Lucky'), t('Get Lucky', 'Daft Punk', { durationMs: 369_000 }))).toBe(false); });
  it('does not merge when the primary artist is missing on either side', () => { expect(sameRecording(t('X', ''), t('X', ''))).toBe(false); });
  it('"Song (Live)" and "Song (Live)" from two providers are the same live recording', () => { expect(sameRecording(t('Song (Live)', 'A'), t('Song - Live', 'A'))).toBe(true); });
});

describe('dedupeTracks keeps provenance and the best playable copy', () => {
  it('merges true duplicates, keeps the full-stream copy as primary and the rest as alternates', () => {
    const [m] = dedupeTracks([t('Song', 'A', { provider: 'spotify', id: 'spotify:1', isrc: 'ZZZZZ1111111' }, { kind: 'none', reason: 'x' }), t('Song', 'A', { id: 'jamendo:1' })]);
    expect(m).toMatchObject({ id: 'jamendo:1', isrc: 'ZZZZZ1111111', alternates: [{ id: 'spotify:1' }] });
  });
  it('an original, its live version and a remix stay three results', () => { expect(dedupeTracks([t('S', 'A'), t('S (Live)', 'A'), t('S (Remix)', 'A')])).toHaveLength(3); });
});

describe('helpers', () => {
  it('versionTags / normalize', () => {
    expect(versionTags('Song (Live) [Remix]')).toEqual(['live', 'remix']); expect(versionTags('Remastered Classic')).toEqual([]);
    expect(normalize('Beyoncé – Halo (Remastered 2011)')).toBe('beyonce halo');
  });
  it('availability distinguishes full, Premium and metadata-only', () => {
    expect(availability(t('a'))).toBe('full'); expect(availability(t('a', 'A', {}, { kind: 'spotify', uri: 'spotify:track:1' }))).toBe('spotify'); expect(availability(t('a', 'A', {}, { kind: 'none', reason: 'r' }))).toBe('metadata');
  });
});

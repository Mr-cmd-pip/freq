import { describe, expect, it } from 'vitest';
import { cleanIsrc, isIsrc, isMbid, MusicBrainz } from '../src/providers/musicbrainz';
import { fakeHttp } from './helpers';

const REL = '76df3287-6cda-33eb-8e9a-044b5e15ffdd', RG = 'c4bfd2d1-0ed5-3a85-85cf-6e2caa4e8e9c', REC = '0e1b7e5a-0d0b-4f6e-9d3c-7c5f6a0f6a11';
const res = (status: number, headers: Record<string, string> = {}) => new Response(null, { status, headers });
const mbWith = (routes: Record<string, unknown>, cover: (url: string, init?: RequestInit) => Promise<Response> = async () => res(307)) =>
  new MusicBrainz('https://example.test', fakeHttp(routes).http, cover);

describe('identifier validation', () => {
  it('accepts well-formed MBIDs / ISRCs only', () => {
    expect(isMbid(REL)).toBe(true); expect(isMbid('rel-1')).toBe(false); expect(isMbid('../../etc/passwd')).toBe(false); expect(isMbid(undefined)).toBe(false);
    expect(isIsrc('USQX91300809')).toBe(true); expect(isIsrc('us-qx9-13-00809')).toBe(true); expect(isIsrc('GOOD')).toBe(false); expect(isIsrc('USQX9130080')).toBe(false);
    expect(cleanIsrc('us-qx9-13-00809')).toBe('USQX91300809');
  });
});

describe('MusicBrainz lookups', () => {
  it('ISRC lookup uses /ws/2/isrc/, prefers a recording that has releases, and returns only valid ids', async () => {
    const f = fakeHttp({ '/ws/2/isrc/USQX91300809': { recordings: [{ id: 'junk', releases: [] }, { id: REC, releases: [{ id: REL, status: 'Official', date: '2013-04-19', 'release-group': { id: RG } }] }] } });
    const e = await new MusicBrainz('c', f.http).byIsrc('us-qx9-13-00809');
    expect(e).toEqual({ mbid: REC, releaseMbid: REL, releaseGroupMbid: RG, releaseDate: '2013-04-19' });
    expect(f.calls[0]).toContain('/isrc/USQX91300809?');
  });
  it('an unknown ISRC (404) is "no match", not an error; a malformed one is rejected before any request', async () => {
    const f = fakeHttp({ '/ws/2/isrc/': () => new Response('{}', { status: 404 }) });
    expect(await new MusicBrainz('c', f.http).byIsrc('USQX91300809')).toEqual({});
    await expect(new MusicBrainz('c', f.http).byIsrc('GOOD')).rejects.toMatchObject({ status: 400 });
    expect(f.calls).toHaveLength(1);
  });
  it('MusicBrainz 503 (throttled) surfaces as an HttpError the guard can act on', async () => {
    const f = fakeHttp({ '/ws/2/isrc/': () => new Response('busy', { status: 503, headers: { 'retry-after': '1' } }) });
    await expect(new MusicBrainz('c', f.http).byIsrc('USQX91300809')).rejects.toMatchObject({ status: 503 });
  });
  const rec = (o: object) => ({ recordings: [{ id: REC, score: 100, title: 'Get Lucky', length: 248000, 'artist-credit': [{ name: 'Daft Punk' }], releases: [{ id: REL }], ...o }] });
  it('recording match: exact title/artist/duration is accepted', async () => {
    expect((await mbWith({ '/ws/2/recording': rec({}) }).matchRecording({ title: 'Get Lucky', artist: 'Daft Punk', durationMs: 248500 })).mbid).toBe(REC);
  });
  it.each([
    ['low score', { score: 80 }, {}],
    ['different title', { title: 'Lose Yourself to Dance' }, {}],
    ['live version when the studio one was asked for', { title: 'Get Lucky (Live)' }, {}],
    ['a remix', { title: 'Get Lucky (Radio Edit Remix)' }, {}],
    ['another artist', { 'artist-credit': [{ name: 'Some Cover Band' }] }, {}],
    ['duration 20 s away', { length: 268000 }, {}],
  ])('recording match rejects %s', async (_n, over, _x) => {
    expect(await mbWith({ '/ws/2/recording': rec(over) }).matchRecording({ title: 'Get Lucky', artist: 'Daft Punk', durationMs: 248000 })).toEqual({});
  });
  it('escapes quotes in the Lucene query', async () => {
    const f = fakeHttp({ '/ws/2/recording': { recordings: [] } });
    await new MusicBrainz('c', f.http).matchRecording({ title: 'Say "Hi"', artist: 'A' });
    expect(decodeURIComponent(f.calls[0]!)).toContain('recording:"Say \\"Hi\\""');
  });
});

describe('Cover Art Archive outcomes are kept apart', () => {
  it('found: 307 redirect or 200; the URL is the front-500 of the release', async () => {
    expect(await mbWith({}, async () => res(307)).cover(REL)).toEqual({ status: 'found', url: `https://coverartarchive.org/release/${REL}/front-500` });
    expect(await mbWith({}, async () => res(200)).cover(REL)).toMatchObject({ status: 'found' });
  });
  it('a missing front image on the release falls back to the release group', async () => {
    const seen: string[] = [];
    const r = await mbWith({}, async (u) => { seen.push(u); return u.includes('/release-group/') ? res(307) : res(404); }).cover(REL, RG);
    expect(r).toEqual({ status: 'found', url: `https://coverartarchive.org/release-group/${RG}/front-500` });
    expect(seen).toHaveLength(2);
  });
  it('404 everywhere = missing (cacheable), 400 = invalid, malformed id = invalid without any request', async () => {
    expect(await mbWith({}, async () => res(404)).cover(REL, RG)).toEqual({ status: 'missing' });
    expect(await mbWith({}, async () => res(400)).cover(REL)).toEqual({ status: 'invalid' });
    let calls = 0;
    expect(await mbWith({}, async () => { calls++; return res(307); }).cover('rel-1')).toEqual({ status: 'invalid' });
    expect(calls).toBe(0);
  });
  it('503/429 = rate_limited (with Retry-After), a network failure or 500 = outage; neither is "missing"', async () => {
    expect(await mbWith({}, async () => res(503, { 'retry-after': '3' })).cover(REL)).toEqual({ status: 'rate_limited', retryAfterMs: 3000 });
    expect(await mbWith({}, async () => res(429)).cover(REL)).toMatchObject({ status: 'rate_limited' });
    expect(await mbWith({}, async () => res(500)).cover(REL)).toMatchObject({ status: 'outage' });
    expect(await mbWith({}, async () => { throw new Error('boom'); }).cover(REL)).toMatchObject({ status: 'outage', detail: 'boom' });
  });
});

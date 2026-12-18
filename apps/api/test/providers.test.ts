import { describe, expect, it } from 'vitest';
import { AudiusProvider } from '../src/providers/audius';
import { DeezerProvider } from '../src/providers/deezer';
import { ITunesProvider } from '../src/providers/itunes';
import { ccName, JamendoProvider } from '../src/providers/jamendo';
import { MusicBrainz } from '../src/providers/musicbrainz';
import { fakeHttp, fixture } from './helpers';

describe('DeezerProvider (real response fixtures)', () => {
  it('normalizes search: seconds -> ms, preview playback, ISRC, artwork', async () => {
    const { http } = fakeHttp({ '/search?': fixture('deezer_search.json') });
    const [t] = await new DeezerProvider(http).searchTracks('starboy', 1);
    expect(t).toMatchObject({ id: 'deezer:136889400', title: 'Starboy', durationMs: 230_000, isrc: 'USUG11600976', playback: { kind: 'preview' } });
    expect(t!.artists[0]!.name).toBe('The Weeknd');
    expect(t!.artworkUrl).toMatch(/^https:/);
  });
  it('marks a track without preview as not playable, with a reason', async () => {
    const { http } = fakeHttp({ '/search?': { data: [{ id: 1, title: 'x', duration: 10, preview: '', artist: { name: 'a' } }] } });
    const [t] = await new DeezerProvider(http).searchTracks('x');
    expect(t!.playback).toMatchObject({ kind: 'none' });
  });
  it('EMPTY editorial releases -> falls back to the albums chart, labelled honestly', async () => {
    const { http, calls } = fakeHttp({ '/editorial/0/releases': { data: [], total: 0 }, '/chart/0/albums': fixture('deezer_albums.json') });
    const shelf = await new DeezerProvider(http).getNewReleases();
    expect(calls[0]).toContain('/editorial/0/releases');
    expect(shelf.title).toBe('Trending albums');
    expect(shelf.title).not.toMatch(/new/i);
    expect(shelf.note).toMatch(/not new releases/i);
    expect(shelf.albums.length).toBeGreaterThan(0);
  });
  it('uses the editorial feed when Deezer restores it', async () => {
    const { http, calls } = fakeHttp({ '/editorial/0/releases': { data: [{ id: 7, title: 'Fresh', artist: { id: 1, name: 'A' } }] } });
    const shelf = await new DeezerProvider(http).getNewReleases();
    expect(shelf.title).toBe('New releases');
    expect(calls).toHaveLength(1);
  });
  it('maps Deezer quota errors (HTTP 200 + error body) to 429', async () => {
    const { http } = fakeHttp({ '/search?': { error: { type: 'Exception', message: 'Quota limit exceeded', code: 4 } } });
    await expect(new DeezerProvider(http).searchTracks('x')).rejects.toMatchObject({ status: 429 });
  });
});

describe('ITunesProvider (real fixture)', () => {
  it('keeps ms durations, upgrades artwork, preview playback', async () => {
    const { http } = fakeHttp({ '/search?': fixture('itunes.json') });
    const [t] = await new ITunesProvider(http).searchTracks('daft punk');
    expect(t).toMatchObject({ title: 'One More Time', playback: { kind: 'preview' } });
    expect(t!.durationMs).toBeGreaterThan(300_000);
    expect(t!.artworkUrl).toMatch(/600x600bb/);
  });
});

// NOTE: Jamendo/Audius fixtures are hand-written from the documented response shape (no key / not verified live).
describe('JamendoProvider', () => {
  const row = { id: '1', name: 'Song', duration: 200, artist_id: '5', artist_name: 'Band', album_id: '9', album_name: 'LP', image: 'http://i/x.jpg', audio: 'https://prod.mp3/x', license_ccurl: 'https://creativecommons.org/licenses/by-nc-sa/3.0/', shareurl: 'https://jamendo.com/track/1' };
  it('full playback + CC license attribution', async () => {
    const { http, calls } = fakeHttp({ '/tracks/': { headers: { status: 'success' }, results: [row] } });
    const [t] = await new JamendoProvider('CID', http).searchTracks('song');
    expect(calls[0]).toContain('client_id=CID');
    expect(t).toMatchObject({ durationMs: 200_000, playback: { kind: 'full', url: 'https://prod.mp3/x' } });
    expect(t!.attribution).toMatchObject({ license: 'CC BY-NC-SA 3.0', licenseUrl: row.license_ccurl });
  });
  it('surfaces Jamendo API failures instead of returning empty', async () => {
    const { http } = fakeHttp({ '/tracks/': { headers: { status: 'failed', error_message: 'invalid client_id' }, results: [] } });
    await expect(new JamendoProvider('bad', http).searchTracks('x')).rejects.toThrow(/invalid client_id/);
  });
  it('ccName', () => expect(ccName('https://creativecommons.org/licenses/by/4.0/')).toBe('CC BY 4.0'));
});

describe('AudiusProvider', () => {
  it('builds a stream URL and respects is_streamable', async () => {
    const { http } = fakeHttp({ '/tracks/search': { data: [
      { id: 'a1', title: 'T', duration: 120, user: { id: 'u', name: 'Indie' }, artwork: { '480x480': 'http://art' }, is_streamable: true },
      { id: 'a2', title: 'U', duration: 90, user: { id: 'u', name: 'Indie' }, is_streamable: false }] } });
    const [a, b] = await new AudiusProvider(http).searchTracks('t');
    expect(a!.playback).toEqual({ kind: 'full', url: 'https://api.audius.co/v1/tracks/a1/stream?app_name=freq' });
    expect(b!.playback.kind).toBe('none');
  });
});

describe('MusicBrainz', () => {
  it('maps ISRC -> MBID + Cover Art Archive URL; empty result -> {}', async () => {
    const mb = new MusicBrainz('x', fakeHttp({ 'isrc%3AGOOD': { recordings: [{ id: 'rec-1', releases: [{ id: 'rel-1' }] }] }, 'isrc%3ANONE': { recordings: [] } }).http);
    expect(await mb.byIsrc('GOOD')).toEqual({ mbid: 'rec-1', releaseMbid: 'rel-1', artworkUrl: 'https://coverartarchive.org/release/rel-1/front-500' });
    expect(await mb.byIsrc('NONE')).toEqual({});
  });
});

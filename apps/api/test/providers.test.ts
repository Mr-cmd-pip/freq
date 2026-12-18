import { describe, expect, it } from 'vitest';
import { ITunesProvider } from '../src/providers/itunes';
import { ccName, JamendoProvider } from '../src/providers/jamendo';
import { MusicBrainz } from '../src/providers/musicbrainz';
import { fakeHttp, fixture } from './helpers';

describe('ITunesProvider (real fixture)', () => {
  it('keeps ms durations, upgrades artwork, preview playback', async () => {
    const { http } = fakeHttp({ '/search?': fixture('itunes.json') });
    const [t] = await new ITunesProvider(http).searchTracks('daft punk');
    expect(t).toMatchObject({ title: 'One More Time', playback: { kind: 'preview' } });
    expect(t!.durationMs).toBeGreaterThan(300_000);
    expect(t!.artworkUrl).toMatch(/600x600bb/);
  });
});

// NOTE: Jamendo fixtures are hand-written from the documented response shape (no key / not verified live).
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

describe('MusicBrainz', () => {
  it('maps ISRC -> MBID + Cover Art Archive URL; empty result -> {}', async () => {
    const mb = new MusicBrainz('x', fakeHttp({ 'isrc%3AGOOD': { recordings: [{ id: 'rec-1', releases: [{ id: 'rel-1' }] }] }, 'isrc%3ANONE': { recordings: [] } }).http);
    expect(await mb.byIsrc('GOOD')).toEqual({ mbid: 'rec-1', releaseMbid: 'rel-1', artworkUrl: 'https://coverartarchive.org/release/rel-1/front-500' });
    expect(await mb.byIsrc('NONE')).toEqual({});
  });
});

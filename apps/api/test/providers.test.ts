import { describe, expect, it } from 'vitest';
import { ccName, JamendoProvider } from '../src/providers/jamendo';
import { MusicBrainz } from '../src/providers/musicbrainz';
import { fakeHttp } from './helpers';

// Fixtures are hand-trimmed from live responses (verified against api.jamendo.com in Dec 2026).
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
  it('artist page: popular tracks + albums, ids carry the artist prefix', async () => {
    const { http } = fakeHttp({
      '/artists/tracks/': { headers: { status: 'success' }, results: [{ id: '5', name: 'Band', image: 'http://i/a.jpg', tracks: [{ ...row, id: '7', album_id: '9' }] }] },
      '/artists/albums/': { headers: { status: 'success' }, results: [{ id: '5', name: 'Band', albums: [{ id: '9', name: 'LP', releasedate: '2018-06-10', image: 'http://i/l.jpg' }] }] },
    });
    const a = (await new JamendoProvider('CID', http).getArtist('artist:5'))!;
    expect(a).toMatchObject({ id: 'jamendo:artist:5', name: 'Band', imageUrl: 'http://i/a.jpg' });
    expect(a.topTracks[0]).toMatchObject({ id: 'jamendo:7', playback: { kind: 'full' } });
    expect(a.albums[0]).toMatchObject({ id: 'jamendo:9', title: 'LP', artists: [{ id: 'jamendo:artist:5', name: 'Band' }] });
  });
  it('unknown artist -> null (-> 404)', async () => {
    const { http } = fakeHttp({ '/artists/': { headers: { status: 'success' }, results: [] } });
    expect(await new JamendoProvider('CID', http).getArtist('artist:0')).toBeNull();
  });
  it('album/artist search and the weekly shelves map to cards with Jamendo attribution', async () => {
    const { http, calls } = fakeHttp({
      '/albums/': { headers: { status: 'success' }, results: [{ id: '9', name: 'LP', artist_id: '5', artist_name: 'Band', releasedate: '2020-01-01', image: 'http://i/l.jpg' }] },
      '/artists/': { headers: { status: 'success' }, results: [{ id: '5', name: 'Band', image: '', shareurl: 'https://www.jamendo.com/artist/5' }] },
      '/tracks/': { headers: { status: 'success' }, results: [row] },
    });
    const j = new JamendoProvider('CID', http);
    expect((await j.searchAlbums('lp'))[0]).toMatchObject({ id: 'jamendo:9', artists: [{ id: 'jamendo:artist:5' }] });
    expect(calls[0]).toContain('namesearch=lp');
    const [a] = await j.searchArtists('band');
    expect(a).toMatchObject({ id: 'jamendo:artist:5', name: 'Band', imageUrl: undefined, attribution: { url: 'https://www.jamendo.com/artist/5' } }); // empty image -> placeholder, not a broken <img>
    expect((await j.getPopularTracks()).tracks).toHaveLength(1);
    expect(calls.at(-1)).toContain('order=popularity_week');
    expect((await j.getFeaturedArtists()).artists[0]!.name).toBe('Band');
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

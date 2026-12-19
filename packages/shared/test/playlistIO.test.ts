import { describe, expect, it } from 'vitest';
import { parseM3U, parsePlaylistFile, parsePlaylistJson, toM3U8, toPlaylistJson, type Track } from '../src';

const t = (id: string, title: string, artist: string, ms = 183_000) => ({ id, provider: 'jamendo', title, artists: [{ name: artist }], durationMs: ms, playback: { kind: 'full', url: 'x' }, attribution: { provider: 'jamendo', label: 'Jamendo', url: `https://www.jamendo.com/track/${id}` } }) as unknown as Track;
const tracks = [t('jamendo:1', 'Glass Hours', 'Test Signal'), t('jamendo:2', 'Night, Bus', 'A & B')];

describe('M3U8', () => {
  it('round-trips ids, titles, artists and durations through our own export', () => {
    const p = parseM3U(toM3U8('Road\nTrip', tracks));
    expect(p.name).toBe('Road Trip');
    expect(p.entries).toEqual([{ id: 'jamendo:1', title: 'Glass Hours', artist: 'Test Signal', durationSec: 183 }, { id: 'jamendo:2', title: 'Night, Bus', artist: 'A & B', durationSec: 183 }]);
  });
  it('reads a plain M3U from another player: EXTINF labels, bare file names, BOM, CRLF, comments', () => {
    const p = parseM3U('\uFEFF#EXTM3U\r\n#EXTINF:215,Some Band - Some Song\r\nC:\\Music\\a.mp3\r\n# a comment\r\n/home/me/Music/03_Other_Song.flac\r\n');
    expect(p.entries).toEqual([{ title: 'Some Song', artist: 'Some Band', durationSec: 215 }, { title: '03 Other Song' }]);
  });
  it('survives junk', () => { expect(parseM3U('').entries).toEqual([]); expect(parseM3U('#EXTINF:abc\n').entries.length).toBe(0); });
});
describe('JSON', () => {
  it('round-trips our export and strips alternates', () => {
    const p = parsePlaylistJson(toPlaylistJson('Mix', tracks)); expect(p.name).toBe('Mix'); expect(p.entries.map((e) => e.id)).toEqual(['jamendo:1', 'jamendo:2']);
  });
  it('accepts a bare list and rejects non-playlists with a readable message', () => {
    expect(parsePlaylistJson('[{"title":"A","artist":"B"}]').entries).toEqual([{ id: undefined, title: 'A', artist: 'B', durationSec: undefined }]);
    expect(() => parsePlaylistJson('{"x":1}')).toThrow(/No tracks/); expect(() => parsePlaylistJson('nope')).toThrow(/valid JSON/);
  });
  it('parsePlaylistFile picks the parser from name or content', () => { expect(parsePlaylistFile('x.json', '[]').entries).toEqual([]); expect(parsePlaylistFile('x.m3u8', '#EXTINF:1,A - B\nz').entries[0]!.title).toBe('B'); });
});

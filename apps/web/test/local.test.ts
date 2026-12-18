import { describe, expect, it } from 'vitest';
import { baseOf, extOf, kindOf, pairKey, pairLyrics, parseName } from '../src/local/names';

describe('local file helpers', () => {
  it('classifies files by extension or MIME type', () => {
    expect(kindOf({ name: 'a.MP3' })).toBe('audio');
    expect(kindOf({ name: 'a.bin', type: 'audio/mpeg' })).toBe('audio');
    expect(kindOf({ name: 'a.lrc' })).toBe('lyrics');
    expect(kindOf({ name: 'a.TTML' })).toBe('lyrics');
    expect(kindOf({ name: 'cover.jpg', type: 'image/jpeg' })).toBeNull();
    expect(kindOf({ name: 'noext' })).toBeNull();
  });
  it('splits names', () => { expect(extOf('x.tar.gz')).toBe('gz'); expect(baseOf('a.b.mp3')).toBe('a.b'); expect(baseOf('plain')).toBe('plain'); });
  it('reads "Artist - Title", track numbers and underscores', () => {
    expect(parseName('Daft Punk - One More Time')).toEqual({ artist: 'Daft Punk', title: 'One More Time' });
    expect(parseName('03 - Daft Punk - Aerodynamic')).toEqual({ artist: 'Daft Punk', title: 'Aerodynamic' });
    expect(parseName('07. Some_Song_Name')).toEqual({ title: 'Some Song Name' });
    expect(parseName('Title - ')).toEqual({ title: 'Title -' });
    expect(parseName('')).toEqual({ title: 'Untitled' });
  });
  it('pairs lyric files with audio by case/punctuation-insensitive name; reports the rest', () => {
    const audio = [{ id: 'a', base: 'Band - First Song' }, { id: 'b', base: 'Second_Song' }];
    const files = [{ name: 'band - first song.LRC' }, { name: 'second song.ttml' }, { name: 'other.lrc' }, { name: 'Second Song.txt' }];
    const { pairs, unmatched } = pairLyrics(audio, files);
    expect(pairs.get('a')!.name).toBe('band - first song.LRC');
    expect(pairs.get('b')!.name).toBe('second song.ttml');                 // first match wins
    expect(unmatched.map((f) => f.name)).toEqual(['other.lrc', 'Second Song.txt']);
    expect(pairKey('A  B!!c')).toBe('a b c');
  });
});

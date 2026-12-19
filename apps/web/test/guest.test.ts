import type { Track } from '@freq/shared';
import { beforeEach, describe, expect, it } from 'vitest';

const mem = new Map<string, string>();
Object.assign(globalThis, { localStorage: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) } });
const { guest, sanitize, clearAll, isEmpty, exportJson, storable } = await import('../src/guest/store');
const { audioKey, remember, recall, forgetAll, count } = await import('../src/local/associations');

const t = (id: string, provider = 'jamendo') => ({ id, provider, title: `T ${id}`, artists: [{ name: 'A' }], durationMs: 1000, playback: { kind: 'full', url: 'u' }, attribution: { provider, label: provider } }) as unknown as Track;
beforeEach(() => { mem.clear(); clearAll(); forgetAll(); });

describe('guest library', () => {
  it('likes are unique, newest first, and survive a reload', async () => {
    await guest.like(t('jamendo:1')); await guest.like(t('jamendo:2')); await guest.like(t('jamendo:1'));
    expect((await guest.likes()).items.map((x) => x.id)).toEqual(['jamendo:1', 'jamendo:2']);
    expect(JSON.parse(mem.get('freq.guest.v1')!).likes).toHaveLength(2);
    await guest.unlike('jamendo:1'); expect((await guest.likes()).items).toHaveLength(1);
  });
  it('never keeps Spotify or local tracks', async () => {
    await guest.like(t('spotify:1', 'spotify')); await guest.addHistory(t('local:1', 'local'));
    expect(isEmpty()).toBe(true); expect(storable(t('x', 'spotify'))).toBe(false);
    await expect(guest.createPlaylist('p').then((p) => guest.addToPlaylist(p.id, t('spotify:2', 'spotify')))).rejects.toThrow();
  });
  it('playlists: create, add, reorder, remove, rename, delete; ids never collide with account ids (negative)', async () => {
    const p = await guest.createPlaylist('  Road  '); expect(p.id).toBeLessThan(0);
    const a = await guest.addToPlaylist(p.id, t('jamendo:1')), b = await guest.addToPlaylist(p.id, t('jamendo:2'));
    await guest.reorderPlaylist(p.id, [b.itemId, a.itemId]);
    expect((await guest.userPlaylist(p.id)).items.map((i) => i.track.id)).toEqual(['jamendo:2', 'jamendo:1']);
    await guest.removeFromPlaylist(p.id, a.itemId); await guest.renamePlaylist(p.id, 'Night');
    expect((await guest.playlists()).items[0]).toMatchObject({ name: 'Night', trackCount: 1 });
    await guest.deletePlaylist(p.id); expect((await guest.playlists()).items).toEqual([]);
  });
  it('history keeps the latest 50, deduped', async () => {
    for (let i = 0; i < 60; i++) await guest.addHistory(t(`jamendo:${i}`));
    await guest.addHistory(t('jamendo:30'));
    const h = (await guest.history()).items; expect(h).toHaveLength(50); expect(h[0]!.id).toBe('jamendo:30'); expect(new Set(h.map((x) => x.id)).size).toBe(50);
  });
  it('reading back damaged or hand-edited data keeps only well-formed entries', () => {
    const d = sanitize({ likes: [t('jamendo:1'), { id: 5 }, null, t('spotify:9', 'spotify')], playlists: [{ id: -3, name: 'x', items: [{ itemId: -9, track: t('jamendo:2') }, { itemId: 'bad' }] }, 'junk'], history: 'nope' });
    expect(d.likes.map((x) => x.id)).toEqual(['jamendo:1']); expect(d.playlists[0]!.items).toHaveLength(1); expect(d.history).toEqual([]); expect(d.nextId).toBeGreaterThan(9);
  });
  it('export is JSON with the library, and delete empties it', async () => {
    await guest.like(t('jamendo:1')); expect(JSON.parse(exportJson()).data.likes).toHaveLength(1);
    clearAll(); expect(isEmpty()).toBe(true); expect(mem.has('freq.guest.v1')).toBe(false);
  });
  it('a full device gives a readable error instead of corrupting', async () => {
    const big = { ...t('jamendo:1'), description: 'x'.repeat(4_100_000) } as Track;
    await expect(guest.like(big)).rejects.toThrow(/full/);
  });
});

describe('remembered lyric files', () => {
  const k = audioKey({ name: 'Song.WAV', size: 10, lastModified: 5 });
  it('same audio file brings its lyrics back; forgetting clears them', () => {
    remember(k, '[00:01.00] hi', 'song.lrc'); expect(recall(k)?.text).toContain('hi'); expect(recall(audioKey({ name: 'song.wav', size: 11, lastModified: 5 }))).toBeUndefined();
    expect(count()).toBe(1); forgetAll(); expect(recall(k)).toBeUndefined();
  });
  it('is capped, dropping the oldest', () => { for (let i = 0; i < 230; i++) remember(`k${i}`, 'x', 'n'); expect(count()).toBeLessThanOrEqual(200); expect(recall('k229')).toBeDefined(); });
});

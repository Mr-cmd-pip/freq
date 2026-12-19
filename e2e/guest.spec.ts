import { expect, test } from '@playwright/test';
import { mkdtempSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { wav } from './fixtures';

/** A WAV carrying an ID3v2.3 tag (title, artist, album, cover) in an `id3 ` chunk: what music-metadata reads for tagged files. */
function taggedWav(): Buffer {
  const frame = (id: string, body: Buffer) => { const h = Buffer.alloc(10); h.write(id, 0); h.writeUInt32BE(body.length, 4); return Buffer.concat([h, body]); };
  const txt = (s: string) => Buffer.concat([Buffer.from([3]), Buffer.from(s, 'utf8')]);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const frames = Buffer.concat([frame('TIT2', txt('Tagged Title')), frame('TPE1', txt('Tag Artist')), frame('TALB', txt('Tag Album')),
    frame('APIC', Buffer.concat([Buffer.from([0]), Buffer.from('image/png\0'), Buffer.from([3]), Buffer.from('\0'), png]))]);
  const size = frames.length, sync = Buffer.from([(size >> 21) & 127, (size >> 14) & 127, (size >> 7) & 127, size & 127]);
  const id3 = Buffer.concat([Buffer.from('ID3'), Buffer.from([3, 0, 0]), sync, frames]), pad = id3.length % 2 ? Buffer.from([0]) : Buffer.alloc(0);
  const ck = Buffer.alloc(8); ck.write('id3 ', 0); ck.writeUInt32LE(id3.length, 4);
  const base = wav(4), extra = Buffer.concat([ck, id3, pad]), out = Buffer.concat([base, extra]);
  out.writeUInt32LE(out.length - 8, 4); return out;
}

test('guest: like + playlist persist across reload, M3U8/JSON export, import, and delete everything', async ({ page }) => {
  await page.goto('/search');
  await page.getByLabel('Search songs, albums or artists').fill('glass');
  await page.getByRole('button', { name: 'Like Glass Hours' }).click();
  await page.getByRole('button', { name: 'More options for Glass Hours' }).click();
  await page.getByRole('menuitem', { name: 'Add to playlist…' }).click();
  await page.getByLabel('New playlist name').fill('Night Drive');
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByText('Added to Night Drive')).toBeVisible();
  await page.reload();
  await page.goto('/library');
  await expect(page.getByTestId('storage-note')).toContainText('Nothing is sent to Freq’s servers');
  await page.screenshot({ path: 'docs/screenshots/phase5/guest-library.png', fullPage: true });
  await page.locator('#main').getByRole('link', { name: /Night Drive/ }).first().click();
  await expect(page.getByLabel('Playlist name')).toHaveValue('Night Drive');

  const [m3u] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export M3U8' }).click()]);
  expect(m3u.suggestedFilename()).toBe('Night Drive.m3u8');
  const text = readFileSync((await m3u.path())!, 'utf8');
  expect(text).toContain('#EXTM3U'); expect(text).toContain('#PLAYLIST:Night Drive'); expect(text).toContain('Glass Hours');
  const [json] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export JSON' }).click()]);
  expect(JSON.parse(readFileSync((await json.path())!, 'utf8')).tracks[0].title).toBe('Glass Hours');

  // import the file we just exported: it becomes a second playlist (matched by id, never audio)
  await page.goto('/library');
  await page.getByLabel('Playlist file').setInputFiles({ name: 'friend.m3u8', mimeType: 'audio/x-mpegurl', buffer: Buffer.from(text.replace('Night Drive', 'From a friend')) });
  await expect(page.getByRole('status').filter({ hasText: 'Imported' })).toContainText('“From a friend”: 1 track added');
  await expect(page.locator('#main').getByRole('link', { name: /From a friend/ }).first()).toBeVisible();
  await page.getByLabel('Playlist file').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"x":1}') });
  await expect(page.getByRole('status').filter({ hasText: 'No tracks' })).toBeVisible();

  const [all] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export my data' }).click()]);
  expect(JSON.parse(readFileSync((await all.path())!, 'utf8')).data.playlists).toHaveLength(2);
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'Delete everything on this device' }).click();
  await expect(page.getByText('Everything stored on this device was deleted.')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('freq.guest.v1'))).toBeNull();
  await expect(page.locator('#main').getByRole('link', { name: /Night Drive/ })).toHaveCount(0);
});

test('signing in offers a reviewable move of the device library; duplicates are flagged and nothing is lost', async ({ page }) => {
  await page.goto('/search');
  await page.getByLabel('Search songs, albums or artists').fill('glass');
  await page.getByRole('button', { name: 'Like Glass Hours' }).click();
  await page.getByLabel('Search songs, albums or artists').fill('night bus');
  await page.getByRole('button', { name: 'Like Night Bus Home' }).click();
  await page.goto('/login');
  await page.getByRole('button', { name: 'Start as a demo listener' }).click();
  const dlg = page.getByRole('dialog', { name: /Move your on-device library/ });
  await expect(dlg).toBeVisible();
  await expect(dlg).toContainText('Liked songs (2)');
  await page.screenshot({ path: 'docs/screenshots/phase5/migration-review.png' });
  await dlg.getByRole('checkbox', { name: /Night Bus Home/ }).uncheck();          // review: leave one behind
  await dlg.getByRole('button', { name: 'Move 1 selected' }).click();
  await expect(dlg.getByRole('status')).toContainText('Moved 1 item');
  await dlg.getByRole('button', { name: 'Close' }).click();
  const left = await page.evaluate(() => JSON.parse(localStorage.getItem('freq.guest.v1') ?? '{}').likes.map((t: { title: string }) => t.title));
  expect(left).toEqual(['Night Bus Home']);                                         // only the moved item left the device
  await page.goto('/library');
  await expect(page.getByTestId('storage-note')).toContainText('stored in your Freq account');
  await expect(page.locator('#main').getByText('Glass Hours').first()).toBeVisible();
});

test('local files: embedded title/artist/album/cover are read, and lyrics stay associated after re-adding the same file', async ({ page }) => {
  const dir = mkdtempSync(join(tmpdir(), 'freq-')), f = join(dir, 'track01.wav');
  const l = join(dir, 'track01.lrc'); writeFileSync(l, '[00:00.50]Remembered line\n[00:03.00]Next');
  writeFileSync(f, taggedWav()); utimesSync(f, 1_700_000_000, 1_700_000_000);        // a real file keeps its modified time between visits
  await page.goto('/local');
  await page.getByLabel('Choose audio and lyrics files').setInputFiles([f, l]);
  await expect(page.getByRole('button', { name: /^Play Tagged Title/ })).toBeVisible();
  await expect(page.getByText('Tag Artist').first()).toBeVisible();
  const art = await page.locator('#main img[src^="blob:"]').first().evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0);
  expect(art).toBe(true);
  await page.screenshot({ path: 'docs/screenshots/phase5/local-tags.png' });
  // reload: files are gone (browsers can't keep them), add the same audio WITHOUT the .lrc: the lyrics come back from this device
  await page.reload();
  await page.getByLabel('Choose audio and lyrics files').setInputFiles([f]);
  await expect(page.getByText('Tagged Title: lyrics attached')).toBeVisible();
});

test('settings/library explain what is stored where, and playback preferences persist', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('freq-player', JSON.stringify({ state: { volume: 0.3, shuffle: true, repeat: 'all', crossfade: 4 }, version: 0 })));
  await page.reload();
  const st = await page.evaluate(() => JSON.parse(localStorage.getItem('freq-player')!).state);
  expect(st).toMatchObject({ volume: 0.3, shuffle: true, repeat: 'all' });
  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: 'Where your data lives' })).toBeVisible();
});

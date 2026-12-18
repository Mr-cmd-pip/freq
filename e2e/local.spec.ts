import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

import { file, LRC, wav } from './fixtures';

test('local audio + a same-named .lrc: plays, shows synced lyrics from the file, never touches the server', async ({ page }) => {
  const api: string[] = [];
  page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.startsWith('/api/') && !['/api/health', '/api/config'].includes(u.pathname)) api.push(u.pathname); });
  await page.goto('/local');
  await page.getByLabel('Choose audio and lyrics files').setInputFiles([
    file('Test Band - First Song.wav', 'audio/wav', wav(8)), file('test band - first song.LRC', 'text/plain', Buffer.from(LRC)),
  ]);
  await expect(page.getByRole('button', { name: /^Play First Song/ })).toBeVisible();
  await expect(page.getByText('Test Band').first()).toBeVisible();
  await expect(page.getByText('First Song: lyrics attached')).toBeVisible();
  await expect(page.getByRole('button', { name: /Like First Song/ })).toHaveCount(0);          // not a library item
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations.map((v) => v.id)).toEqual([]);
  await page.getByRole('button', { name: /^Play First Song/ }).click();
  await expect(page.getByRole('contentinfo', { name: 'Player' }).getByRole('button', { name: 'Pause' })).toBeVisible();
  await page.getByRole('button', { name: 'Lyrics', exact: true }).click();
  await expect(page.getByText('Source: Your file (test band - first song.LRC)')).toBeVisible();
  await expect(page.getByText('Line-synced')).toBeVisible();            // a plain LRC times whole lines, and says so
  await expect(page.getByText('Hello from my own file')).toBeVisible();
  await expect(page.getByRole('link', { name: /Report lyrics/ })).toHaveCount(0);
  await page.screenshot({ path: 'e2e/screenshots/local-lyrics.png' });
  expect(api).toEqual([]);                                                                       // no lyrics/catalog/library call (only the app's own startup config check is exempt)
});

test('attach lyrics later from the lyrics panel; wrong file types and broken audio are explained', async ({ page }) => {
  await page.goto('/local');
  await page.getByLabel('Choose audio and lyrics files').setInputFiles([
    file('Plain Song.wav', 'audio/wav', wav(4)), file('notes.pdf', 'application/pdf', Buffer.from('%PDF')),
    file('Broken.mp3', 'audio/mpeg', Buffer.from('this is not audio')), file('Orphan.lrc', 'text/plain', Buffer.from(LRC)),
  ]);
  const notes = page.getByRole('status').filter({ hasText: 'skipped' });
  await expect(notes).toContainText('“notes.pdf” isn’t an audio or lyrics file');
  await expect(notes).toContainText('“Broken.mp3” can’t be played');
  await expect(notes).toContainText('“Orphan.lrc” didn’t match any audio file');
  await expect(page.getByText('Plain Song: no lyrics yet')).toBeVisible();
  await page.getByRole('button', { name: /^Play Plain Song/ }).click();
  await page.getByRole('button', { name: 'Lyrics', exact: true }).click();
  await expect(page.getByText('No lyrics attached to this file yet.')).toBeVisible();
  await page.getByLabel('Add a .lrc / .ttml / .txt file').setInputFiles(file('anything.txt', 'text/plain', Buffer.from('Just some words\nno timing at all')));
  await expect(page.getByText('Just some words')).toBeVisible();                                 // plain text -> static lyrics
  await expect(page.getByText('Not synced')).toBeVisible();
  await page.getByLabel('Replace lyrics file').setInputFiles(file('x.lrc', 'text/plain', Buffer.from(LRC)));
  await expect(page.getByText('Line-synced')).toBeVisible();
  await expect(page.getByText('Hello from my own file')).toBeVisible();
});

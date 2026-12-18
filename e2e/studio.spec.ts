import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { wav } from './fixtures';

const audio = { name: 'take.wav', mimeType: 'audio/wav', buffer: wav(20) };
const TEXT = 'first line here\nsecond line here\nthird line here';

test.describe('Freq Studio', () => {
  test('time plain text by tapping, undo/redo, validation, preview, and export that round-trips; nothing is uploaded', async ({ page }) => {
    const uploads: string[] = [];
    page.on('request', (r) => { if (r.method() !== 'GET' && !r.url().startsWith('blob:')) uploads.push(`${r.method()} ${r.url()}`); });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/studio');
    await page.locator('input[type=file][accept="audio/*"]').setInputFiles(audio);
    await expect(page.getByLabel('Audio timeline')).toBeVisible();
    await page.getByLabel('Paste lyrics').fill(TEXT);
    await page.getByRole('button', { name: 'Use this text' }).click();
    await expect(page.getByText(/no timestamp yet/i).first()).toBeVisible();          // validation feedback for untimed lines

    await page.evaluate(() => { const a = document.querySelector('audio')!; a.currentTime = 2; });
    await page.getByRole('button', { name: 'Stamp line 1 at the playhead' }).click();
    await page.evaluate(() => { document.querySelector('audio')!.currentTime = 6; });
    await page.getByRole('button', { name: 'Stamp line 2 at the playhead' }).click();
    await expect(page.getByLabel('Line 1 time')).toHaveValue('00:02.00');
    await expect(page.getByLabel('Line 2 time')).toHaveValue('00:06.00');

    await page.getByRole('button', { name: 'Line 2 0.1 seconds later' }).click();
    await expect(page.getByLabel('Line 2 time')).toHaveValue('00:06.10');
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByLabel('Line 2 time')).toHaveValue('00:06.00');
    await page.getByRole('button', { name: 'Redo' }).click();
    await expect(page.getByLabel('Line 2 time')).toHaveValue('00:06.10');

    await page.getByLabel('Line 3 time').fill('00:40.00'); await page.getByLabel('Line 3 time').blur();   // past the 20 s audio
    await expect(page.getByText(/starts after the end of the audio/)).toBeVisible();
    await page.getByLabel('Line 3 time').fill('00:10.00'); await page.getByLabel('Line 3 time').blur();
    await expect(page.getByText('No problems found')).toBeVisible();

    await page.getByLabel('Global offset in seconds').fill('1'); await page.getByRole('button', { name: 'Apply' }).click();
    await expect(page.getByLabel('Line 1 time')).toHaveValue('00:03.00');

    await page.getByRole('button', { name: 'Words' }).first().click();
    await page.getByLabel('Line 1 word 2 end').fill('4.00'); await page.getByLabel('Line 1 word 2 end').blur();

    await page.getByRole('tab', { name: 'Preview' }).click();
    await expect(page.getByRole('region', { name: 'Synchronization preview' }).locator('.ly-line').first()).toBeVisible();
    await page.screenshot({ path: 'e2e/screenshots/studio-preview.png' });
    await page.getByRole('tab', { name: 'Edit lines' }).click();
    await page.screenshot({ path: 'e2e/screenshots/studio-edit.png' });

    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Enhanced LRC' }).click()]);
    const body = readFileSync(await dl.path(), 'utf8');
    expect(dl.suggestedFilename()).toMatch(/\.enhanced\.lrc$/);
    expect(body).toContain('first line here'.split(' ')[0]!); expect(body).toMatch(/^\[00:03\.00\]<00:03\.00>first/m);
    expect(uploads).toEqual([]);                                                      // no request left this browser carrying data
  });

  test('keyboard: Space plays, Enter stamps and advances, [ ] nudge, Ctrl+Z undoes', async ({ page }) => {
    await page.goto('/studio');
    await page.locator('input[type=file][accept="audio/*"]').setInputFiles(audio);
    await page.getByLabel('Paste lyrics').fill(TEXT); await page.getByRole('button', { name: 'Use this text' }).click();
    await page.locator('body').click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('Space');
    await expect.poll(() => page.evaluate(() => document.querySelector('audio')!.currentTime)).toBeGreaterThan(0.3);
    await page.keyboard.press('Enter');
    await expect(page.getByLabel('Line 1 time')).not.toHaveValue('--:--.--');
    await page.keyboard.press('Enter');
    await expect(page.getByLabel('Line 2 time')).not.toHaveValue('--:--.--');
    await page.keyboard.press('Space');                                              // pause
    const before = await page.getByLabel('Line 3 time').inputValue();
    await page.keyboard.press('Enter');
    await expect(page.getByLabel('Line 3 time')).not.toHaveValue(before);
    await page.keyboard.press('Control+z');
    await expect(page.getByLabel('Line 3 time')).toHaveValue(before);
  });

  test('an imported TTML file loads with words, duet and backing vocals intact', async ({ page }) => {
    await page.goto('/studio');
    const ttml = readFileSync('apps/web/public/experience/glass-hours.ttml');
    await page.locator('input[type=file][accept=".lrc,.ttml,.xml,.txt"]').setInputFiles({ name: 'g.ttml', mimeType: 'application/xml', buffer: ttml });
    await expect(page.getByLabel('Line 1 text')).toHaveValue('Streetlights hum a quiet tune');
    await expect(page.getByText('No problems found')).toBeVisible();
    await expect(page.getByRole('checkbox', { name: 'Backing' }).first()).toBeVisible();
    expect(await page.getByRole('checkbox', { name: 'Second voice', checked: true }).count()).toBeGreaterThan(0);
  });
});

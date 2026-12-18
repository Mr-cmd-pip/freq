import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { file, LRC, TTML, wav } from './fixtures';

const dialog = (page: Page) => page.getByRole('dialog', { name: 'Now playing' });
const axe = async (page: Page) => (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);

/** Loads a local track with the given lyric file (or none) and starts it. */
async function load(page: Page, lyric?: ReturnType<typeof file>) {
  await page.goto('/local');
  await page.getByLabel('Choose audio and lyrics files').setInputFiles([file('Band - Song.wav', 'audio/wav', wav(20)), ...(lyric ? [lyric] : [])]);
  await page.getByRole('button', { name: /^Play Song/ }).click();
  await expect(page.getByRole('contentinfo', { name: 'Player' }).getByRole('button', { name: 'Pause' })).toBeVisible();
}

test('sync-quality indicator is honest for each kind of lyric file', async ({ page }) => {
  await load(page, file('Band - Song.ttml', 'application/xml', Buffer.from(TTML)));
  await page.keyboard.press('e'); await dialog(page).getByRole('button', { name: 'Lyrics', exact: true }).click();
  const badge = dialog(page).locator('[data-sync]');
  await expect(badge).toHaveAttribute('data-sync', 'word');
  await expect(badge).toContainText('Word-synced');
  await expect(badge).toContainText('Every word is timed by the source');
  await expect(dialog(page).getByText('Sing')).toBeVisible();

  await dialog(page).getByLabel('Replace lyrics file').setInputFiles(file('x.lrc', 'text/plain', Buffer.from(LRC)));
  await expect(badge).toHaveAttribute('data-sync', 'estimated');
  await expect(badge).toContainText('Line-synced');
  await expect(badge).toContainText('word timing is estimated');                  // never passes estimated words off as real

  await dialog(page).getByLabel('Replace lyrics file').setInputFiles(file('x.txt', 'text/plain', Buffer.from('Just words\nno timing')));
  await expect(badge).toHaveAttribute('data-sync', 'none');
  await expect(badge).toContainText('Not synced');
  await expect(dialog(page).getByRole('group', { name: 'Lyrics timing offset' })).toHaveCount(0);   // nothing to nudge
});

test('timing adjustment is acknowledged in the indicator', async ({ page }) => {
  await load(page, file('Band - Song.lrc', 'text/plain', Buffer.from(LRC)));
  await page.keyboard.press('e'); await page.keyboard.press('l');
  await dialog(page).getByRole('button', { name: '+0.1s: show lyrics earlier' }).click();
  await expect(dialog(page).locator('[data-sync]')).toContainText('Your timing adjustment: +0.1s');
});

test('immersive lyrics: large synced lyrics beside the controls; L toggles; focus mode keeps lyrics and fades the rest', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await load(page, file('Band - Song.ttml', 'application/xml', Buffer.from(TTML)));
  await page.keyboard.press('e'); await page.keyboard.press('l');
  const lyrics = dialog(page).getByRole('region', { name: 'Lyrics' });
  await expect(lyrics).toBeVisible();
  await expect(dialog(page).getByRole('button', { name: 'Pause' })).toBeVisible();          // controls stay next to the lyrics
  expect(await lyrics.locator('.ly-line').first().evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThan(36);   // bigger than the side panel
  await expect(lyrics.locator('.ly-line[data-s="active"]')).toContainText(/Sing|Right/, { timeout: 8000 });
  expect(await axe(page)).toEqual([]);
  await page.screenshot({ path: 'e2e/screenshots/lyrics-immersive.png' });

  await page.keyboard.press('f');
  await expect(dialog(page)).toHaveAttribute('data-idle', 'true', { timeout: 6000 });
  await expect(dialog(page).getByRole('button', { name: 'Pause' })).toBeHidden();
  await expect(dialog(page).locator('[data-sync]')).toBeHidden();                           // badge and timing controls fade too
  await expect(lyrics.locator('.ly-line[data-s="active"]')).toBeVisible();                  // the lyrics never do
  await page.screenshot({ path: 'e2e/screenshots/lyrics-immersive-focus.png' });
  // Esc leaves focus mode first, then closes the player; a browser that went full screen consumes one Esc to leave it, and timing varies by engine.
  for (let i = 0; i < 4 && await dialog(page).isVisible(); i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(500); }
  await expect(dialog(page)).toBeHidden();
});

test('immersive lyrics on a phone: title, lyrics and controls all fit', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await load(page, file('Band - Song.ttml', 'application/xml', Buffer.from(TTML)));
  await page.getByRole('button', { name: 'Expand player' }).click();
  await dialog(page).getByRole('button', { name: 'Lyrics', exact: true }).click();
  await expect(dialog(page).getByRole('button', { name: 'Pause' })).toBeInViewport();
  await expect(dialog(page).getByRole('region', { name: 'Lyrics' })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(await axe(page)).toEqual([]);
  await page.screenshot({ path: 'e2e/screenshots/lyrics-immersive-mobile.png' });
});

test('the side panel can hand over to immersive view', async ({ page }) => {
  await load(page, file('Band - Song.lrc', 'text/plain', Buffer.from(LRC)));
  await page.getByRole('button', { name: 'Lyrics', exact: true }).click();
  await page.getByRole('button', { name: 'Immersive' }).click();
  await expect(dialog(page).getByRole('region', { name: 'Lyrics' })).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'Lyrics panel' })).toHaveCount(0);
});

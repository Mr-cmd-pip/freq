import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const axe = async (page: Page, name: string) => {
  await page.waitForTimeout(700);
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`), name).toEqual([]);
};
const shot = (page: Page, n: string) => page.screenshot({ path: `docs/screenshots/refine-after/${n}.png` });
const play = async (page: Page) => { await page.locator('[data-row-play]').first().click(); await expect(page.locator('footer[aria-label="Player"]')).toBeVisible(); };

test('content reflows with the lyrics panel: the chart is two columns while the page is wide and one column once the panel narrows it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/'); await expect(page.getByRole('heading', { name: 'Home', level: 1 })).toBeVisible();
  const cols = () => page.locator('section[aria-label="Demo chart"] > div').evaluate((e) => getComputedStyle(e).gridTemplateColumns.split(' ').length);
  const mainW = () => page.evaluate(() => document.getElementById('main')!.clientWidth);
  expect(await mainW()).toBeGreaterThanOrEqual(960);
  await expect.poll(cols).toBe(2);
  await play(page);
  await page.getByRole('button', { name: 'Lyrics', exact: true }).first().click();
  await expect(page.getByRole('complementary', { name: 'Lyrics panel' })).toBeVisible();
  expect(await mainW()).toBeLessThan(960);
  await expect.poll(cols).toBe(1);   // reorganised, not squeezed
  await shot(page, 'home-lyrics-open-1440');
  await page.setViewportSize({ width: 1920, height: 1000 });
  await expect.poll(cols).toBe(2);   // the same panel on a wide window leaves room for two columns
});

test('lyrics panel resizes with the keyboard and the width is remembered', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/'); await play(page);
  await page.getByRole('button', { name: 'Lyrics', exact: true }).first().click();
  const sep = page.getByRole('separator', { name: 'Resize lyrics panel' });
  const width = () => page.getByRole('complementary', { name: 'Lyrics panel' }).evaluate((e) => Math.round(e.getBoundingClientRect().width));
  expect(await width()).toBe(448);
  await sep.focus(); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft');
  expect(await width()).toBe(480);
  for (let i = 0; i < 40; i++) await page.keyboard.press('ArrowLeft');
  expect(await width()).toBe(640);   // upper limit
  await page.reload(); await play(page);
  await page.getByRole('button', { name: 'Lyrics', exact: true }).first().click();
  expect(await width()).toBe(640);   // remembered
  const box = (await sep.boundingBox())!;   // pointer drag works too
  await page.mouse.move(box.x + 2, box.y + 200); await page.mouse.down(); await page.mouse.move(box.x + 202, box.y + 200, { steps: 6 }); await page.mouse.up();
  expect(await width()).toBe(440);
});

test('featured banner takes its colors from the artwork, stays readable, and offers play, view and save', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const f = page.getByRole('region', { name: 'Featured release' });
  await expect(f).toBeVisible();
  const wash = () => f.evaluate((e) => getComputedStyle(e).backgroundImage);
  await expect.poll(wash).toContain('linear-gradient');
  const first = await wash();
  await page.route('**/api/home', async (r) => { const res = await r.fetch(); const j = await res.json(); if (j.shelves?.[0]?.albums?.[1]) j.shelves[0].albums.reverse(); await r.fulfill({ response: res, json: j }); });
  await page.reload();   // a different featured album gets a different background
  await expect.poll(wash).not.toBe(first);
  await expect(f.getByRole('link', { name: 'View album' })).toBeVisible();
  await expect(f.getByRole('button', { name: /Save album/ })).toBeVisible();
  await shot(page, 'home-1440');
  await axe(page, 'featured banner');
});

test('search rows say each thing once: no artist column, no "Album" link, album hidden when it repeats the title', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/search'); await page.getByLabel('Search songs, albums or artists').fill('glass');
  const row = page.getByRole('list', { name: 'Tracks' }).getByRole('listitem').first();
  await expect(row).toContainText('Glass Hours');
  expect((await row.innerText()).split('Test Signal').length - 1).toBe(1);
  await expect(row.getByRole('link', { name: 'Album', exact: true })).toHaveCount(0);
  await page.route('**/api/search?**', (r) => r.fulfill({ json: { items: [{ id: 'jamendo:7', provider: 'jamendo', title: 'Love Recycle', durationMs: 90000, artists: [{ name: 'LoveRecycle' }], album: { id: 'jamendo:a7', title: 'LoveRecycle' }, playback: { kind: 'full', url: '/x.mp3' }, attribution: { provider: 'jamendo', label: 'Jamendo' } }], errors: [] } }));
  await page.getByLabel('Search songs, albums or artists').fill('love recycle');
  await expect(page.getByRole('list', { name: 'Tracks' }).getByRole('listitem').first()).not.toContainText('· LoveRecycle');
  await shot(page, 'search-1280');
});

test('sidebar lists what was played on this device (guests), and Settings can clear it', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Recently played' })).toHaveCount(0);   // nothing to show yet: no filler
  await play(page);
  const rec = page.getByRole('navigation', { name: 'Main', exact: true }).getByRole('region', { name: 'Recently played' });
  await expect(rec).toContainText('Played on this device');
  await expect(rec.getByRole('button').first()).toContainText('Glass Hours');
  await shot(page, 'sidebar-recent');
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Clear device listening history' }).click();
  await expect(page.getByRole('region', { name: 'Recently played' })).toHaveCount(0);
});

test('sign-in: brand panel, honest benefits, guest path; passes axe in dark and light', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Feel every frequency.', level: 1 })).toBeVisible();
  await expect(page.getByText('Free music needs no account')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Continue as a guest' })).toBeVisible();
  await shot(page, 'login-1280');
  await axe(page, 'sign-in dark');
  await page.getByRole('link', { name: 'Continue as a guest' }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.evaluate(() => localStorage.setItem('freq.theme', 'light')); await page.goto('/login');
  await axe(page, 'sign-in light');
  await page.setViewportSize({ width: 320, height: 700 }); await page.waitForTimeout(300);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

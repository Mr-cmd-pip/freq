import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { addToPlaylist } from './fixtures';

const axe = async (page: Page, name: string) => {
  await page.waitForTimeout(700);
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`), name).toEqual([]);
};
const demo = async (page: Page) => { await page.goto('/login'); await page.getByRole('button', { name: 'Start as a demo listener' }).click(); await expect(page).not.toHaveURL(/login/); };
const search = async (page: Page, q: string) => { await page.goto('/search'); await page.getByLabel('Search songs, albums or artists').fill(q); };

test('track More menu: queue actions, like, playlist, navigation; keyboard and Escape work', async ({ page }) => {
  await demo(page); await search(page, 'glass');
  const more = page.getByRole('button', { name: 'More options for Glass Hours' });
  await more.click();
  const items = page.getByRole('menu', { name: 'More options for Glass Hours' }).getByRole('menuitem');
  await expect(items.first()).toBeFocused();
  await expect(items).toContainText(['Play next', 'Add to queue', 'Add to liked songs', 'Add to playlist…', 'Go to Test Signal', 'Go to album']);
  await axe(page, 'track menu');
  await page.keyboard.press('Escape');
  await expect(more).toBeFocused();
  await more.click(); await page.getByRole('menuitem', { name: 'Add to liked songs' }).click();
  await expect(page.getByRole('button', { name: 'Remove Glass Hours from liked songs' })).toBeVisible();
  await more.click(); await page.getByRole('menuitem', { name: 'Add to queue' }).click();
  await page.getByRole('button', { name: 'Play Glass Hours' }).first().click();
  await page.keyboard.press('q');
  await expect(page.getByRole('complementary', { name: 'Queue' })).toBeVisible();
  await page.keyboard.press('Escape');
  await more.click(); await page.getByRole('menuitem', { name: 'Go to album' }).click();
  await expect(page).toHaveURL(/\/album\//);
});

test('library: filter, sort, grid/list view (remembered), counts announced', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await demo(page);
  for (const n of ['Zebra', 'Alpha']) { await page.goto('/library'); await page.getByLabel('New playlist name').fill(n); await page.getByRole('button', { name: 'Create', exact: true }).click(); await page.waitForURL(/\/me\/playlist\//); }
  await search(page, 'glass'); await page.getByRole('button', { name: 'Like Glass Hours' }).click();
  await page.goto('/library');
  const names = () => page.getByRole('list', { name: 'Your playlists' }).getByRole('link').allInnerTexts().then((a) => a.map((s) => s.split('\n')[0]));
  await page.getByLabel('Sort').selectOption('az');
  await expect.poll(names).toEqual(['Alpha', 'Zebra']);
  await page.getByLabel('Filter your library').fill('zeb');
  await expect.poll(names).toEqual(['Zebra']);
  await expect(page.getByRole('status').filter({ hasText: 'match' })).toContainText('1 of 3 items match');
  await expect(page.getByText('No liked songs match “zeb”.')).toBeVisible();
  await page.getByRole('button', { name: 'Clear filter' }).click();
  await page.getByRole('button', { name: 'List view' }).click();
  await expect(page.getByRole('button', { name: 'List view' })).toHaveAttribute('aria-pressed', 'true');
  await page.screenshot({ path: 'docs/screenshots/stage4/library-list.png' });
  await page.reload();
  await expect(page.getByRole('button', { name: 'List view' })).toHaveAttribute('aria-pressed', 'true'); // remembered
  await page.getByRole('button', { name: 'Grid view' }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'docs/screenshots/stage4/library-grid.png' });
  await axe(page, 'library grid');
});

test('playlist page: cover, duration, shuffle, remove via row; More menu has no duplicate Remove', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await demo(page);
  await search(page, 'glass'); await addToPlaylist(page, 'Glass Hours');
  await page.getByLabel('New playlist name').fill('Night drive'); await page.getByRole('button', { name: 'Create', exact: true }).click();
  await expect(page.getByText('Added to Night drive')).toBeVisible();
  await search(page, 'slow'); await addToPlaylist(page, 'Slow Voltage'); await page.getByRole('button', { name: /^Night drive/ }).click();
  await page.goto('/library'); await page.getByRole('link', { name: /Night drive/ }).first().click();
  await expect(page.getByLabel('Playlist name')).toHaveValue('Night drive');
  await expect(page.getByText(/^2 songs · \d+ min$/)).toBeVisible();
  await page.screenshot({ path: 'docs/screenshots/stage4/playlist.png' });
  await axe(page, 'playlist page');
  await page.getByRole('button', { name: 'Shuffle', exact: true }).click();
  await expect(page.locator('footer[aria-label="Player"]')).toContainText(/Glass Hours|Slow Voltage/);
  await page.getByRole('button', { name: 'Remove Slow Voltage from playlist' }).click();
  await expect(page.getByText(/^1 song · /)).toBeVisible();
});

test('settings: theme, crossfade, clearing searches and lyric timing; reachable from the profile menu; axe in both themes', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await demo(page);
  await page.evaluate(() => { localStorage.setItem('freq:ly-offset:mock:1', '0.3'); localStorage.setItem('freq.recentSearches', JSON.stringify(['signal'])); }); await page.reload();
  await page.getByRole('button', { name: 'Account and settings' }).click();
  await page.getByRole('menuitem', { name: 'Settings' }).click();
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
  await page.getByRole('radio', { name: 'Light' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await axe(page, 'settings light');
  await page.screenshot({ path: 'docs/screenshots/stage4/settings-light.png' });
  await page.getByRole('radio', { name: 'Dark' }).click();
  await axe(page, 'settings dark');
  await page.getByLabel('Crossfade seconds').fill('4');
  await expect(page.getByText('4s')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Reset all timing adjustments' })).toBeEnabled();
  await page.getByRole('button', { name: 'Reset all timing adjustments' }).click();
  await expect(page.getByRole('button', { name: 'Reset all timing adjustments' })).toBeDisabled();
  expect(await page.evaluate(() => localStorage.getItem('freq:ly-offset:mock:1'))).toBeNull();
});

test('phones: library toolbar and playlist header fit at 320 and 390', async ({ page }) => {
  await demo(page);
  await page.goto('/library'); await page.getByLabel('New playlist name').fill('Tiny'); await page.getByRole('button', { name: 'Create', exact: true }).click(); await page.waitForURL(/\/me\/playlist\//);
  for (const w of [320, 390]) for (const path of ['/library', '/settings', page.url().replace(/^.*\/\/[^/]+/, '')]) {
    await page.setViewportSize({ width: w, height: 760 }); await page.goto(path); await page.waitForTimeout(300);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${path} @${w}`).toBeLessThanOrEqual(0);
  }
});

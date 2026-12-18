import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { addToPlaylist } from './fixtures';

// WCAG 2.x A + AA rules, including colour contrast.
async function audit(page: Page, name: string) {
  await page.waitForTimeout(700); // entrance animations (opacity) must finish, or axe measures blended colors
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const bad = r.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
  expect(bad, `${name}`).toEqual([]);
}

test('no WCAG A/AA violations on the main screens (desktop)', async ({ page }) => {
  for (const [path, ready] of [['/', 'Home'], ['/search', 'Search'], ['/login', 'Sign in'], ['/credits', 'Credits & licenses'], ['/report', 'Report lyrics or content'], ['/album/mock:album:1', 'Neon Orchard']] as const) {
    await page.goto(path);
    if (ready) await expect(page.getByRole('heading', { name: ready, exact: true }).first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    await audit(page, path);
  }
});

test('no violations with search results, the player, queue and lyrics panel open; signed-in library', async ({ page }) => {
  await page.goto('/search');
  await page.getByLabel('Search songs, albums or artists').fill('glass');
  await page.getByRole('button', { name: /^Play Glass Hours/ }).click();
  await expect(page.getByRole('contentinfo', { name: 'Player' }).getByRole('button', { name: 'Pause' })).toBeVisible();
  await audit(page, 'search + player');
  await page.getByRole('button', { name: 'Lyrics' }).first().click();
  await expect(page.locator('.ly-line').first()).toBeVisible();
  await audit(page, 'lyrics panel');
  await page.keyboard.press('?');
  await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible();
  await audit(page, 'shortcuts dialog');
});

test('mobile: no violations, no horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of ['/', '/search', '/login', '/credits']) {
    await page.goto(path); await page.waitForLoadState('networkidle');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${path} overflow`).toBe(true);
    await audit(page, `mobile ${path}`);
  }
});

test('signed-in screens: library, playlist page, add-to-playlist dialog', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Start as a demo listener' }).click();
  await expect(page.getByRole('heading', { name: 'Your library' })).toBeVisible();
  await page.getByLabel('New playlist name').fill('A11y'); await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.waitForURL(/\/me\/playlist\//);
  await page.goto('/search'); await page.getByLabel('Search songs, albums or artists').fill('glass');
  await addToPlaylist(page, 'Glass Hours');
  await expect(page.getByRole('dialog')).toBeVisible();
  await audit(page, 'add-to-playlist dialog');
  await page.getByRole('button', { name: /^A11y/ }).click(); await expect(page.getByRole('dialog')).toBeHidden();
  await page.goto('/library'); await expect(page.getByRole('heading', { name: 'Your library' })).toBeVisible();
  await audit(page, 'library');
  await page.locator('#main').getByRole('link', { name: /A11y/ }).click();
  await expect(page.getByRole('list', { name: 'Playlist tracks' }).getByRole('listitem')).toHaveCount(1);
  await audit(page, 'playlist page');
});

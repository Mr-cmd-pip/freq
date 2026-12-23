import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const axe = async (page: Page, name: string) => {
  await page.waitForTimeout(700); // entrance animations (opacity) must finish, or axe measures blended colors
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`), name).toEqual([]);
};
const theme = (page: Page) => page.evaluate(() => document.documentElement.dataset.theme);

test('sidebar collapses to icons with tooltips, keeps labels for assistive tech, and remembers the choice', async ({ page }) => {
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Main', exact: true });
  await expect(nav.getByRole('link', { name: 'Search' })).toBeVisible();
  const wide = (await nav.boundingBox())!.width;
  await nav.getByRole('button', { name: 'Collapse sidebar' }).click();
  await expect.poll(async () => (await nav.boundingBox())!.width).toBeLessThan(wide / 2);
  await expect(nav.getByRole('link', { name: 'Search' })).toBeVisible(); // still has its accessible name
  await nav.getByRole('link', { name: 'Search' }).focus();
  await expect(page.getByRole('tooltip', { name: 'Search' })).toHaveCSS('opacity', '1'); // fully faded in before scanning contrast
  await axe(page, 'collapsed sidebar');
  await page.reload();
  await expect(nav.getByRole('button', { name: 'Expand sidebar' })).toBeVisible();
  await nav.getByRole('button', { name: 'Expand sidebar' }).click();
  await expect(nav.getByRole('button', { name: 'Collapse sidebar' })).toBeVisible();
});

test('top bar: back/forward follow history; search opens the palette; profile menu is keyboard operable', async ({ page }) => {
  await page.goto('/');
  const back = page.getByRole('button', { name: 'Back' }), fwd = page.getByRole('button', { name: 'Forward' });
  await expect(back).toBeDisabled(); await expect(fwd).toBeDisabled();
  await page.getByRole('link', { name: 'Search', exact: true }).first().click(); // sidebar link
  await expect(page.getByRole('heading', { name: 'Search' })).toBeVisible();
  await expect(back).toBeEnabled(); await expect(fwd).toBeDisabled();
  await back.click();
  await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible();
  await expect(fwd).toBeEnabled();
  await fwd.click();
  await expect(page.getByRole('heading', { name: 'Search' })).toBeVisible();
  await expect(page.locator('#main > header').getByRole('button', { name: /Search/ })).toHaveCount(0); // the page has its own field
  await back.click();
  await page.locator('#main > header').getByRole('button', { name: /Search/ }).click();
  await expect(page.getByRole('dialog', { name: 'Search' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Search' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Account and settings' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menuitem', { name: 'Sign in' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitem', { name: 'Settings' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitemradio', { name: 'Dark theme' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Account and settings' })).toBeFocused();
});

test('light theme: switches from the profile menu, persists across reloads, and passes axe on every main screen', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  expect(await theme(page)).toBe('dark');
  await page.getByRole('button', { name: 'Account and settings' }).click();
  await page.getByRole('menuitemradio', { name: 'Light theme' }).click();
  expect(await theme(page)).toBe('light');
  await page.reload();
  expect(await theme(page)).toBe('light');
  for (const [path, ready] of [['/', 'Home'], ['/search?q=orchard', 'Search'], ['/album/mock:album:1', 'Neon Orchard'], ['/local', 'Local files'], ['/credits', 'Credits & licenses'], ['/login', 'Sign in']] as const) {
    await page.goto(path); await expect(page.getByRole('heading', { name: ready }).first()).toBeVisible();
    await axe(page, `light ${path}`);
  }
  await page.goto('/album/mock:album:1');
  await page.getByRole('button', { name: 'Play', exact: true }).first().click();
  await expect(page.getByRole('button', { name: 'Expand player' })).toBeVisible();
  await axe(page, 'light + mini player');
  await page.screenshot({ path: 'e2e/screenshots/stage1-light-album.png' });
  await page.getByRole('button', { name: 'Expand player' }).click();
  await expect(page.getByRole('dialog', { name: 'Now playing' })).toBeVisible();
  expect(await page.getByRole('dialog', { name: 'Now playing' }).evaluate((e) => e.getAttribute('data-theme'))).toBe('dark'); // immersive stays dark
  await axe(page, 'light + expanded player');
});

test('dark by default; "match system" follows the OS preference once chosen', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  expect(await theme(page)).toBe('dark'); // dark-first, regardless of the OS
  await page.getByRole('button', { name: 'Account and settings' }).click();
  await page.getByRole('menuitemradio', { name: 'Match system' }).click();
  expect(await theme(page)).toBe('light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect.poll(() => theme(page)).toBe('dark');
});

test('signed in: sidebar lists the user’s playlists and Liked Songs / Recently Played jump to their sections', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Start as a demo listener' }).click();
  await expect(page).not.toHaveURL(/\/login/);
  await page.goto('/library');
  await page.getByLabel('New playlist name').fill('Night drive');
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(page).toHaveURL(/\/me\/playlist\//);          // the create has finished before we leave
  const nav = page.getByRole('navigation', { name: 'Main', exact: true });
  await page.goto('/');
  await expect(nav.getByRole('region', { name: 'Playlists' }).getByRole('link', { name: 'Night drive' })).toBeVisible();
  await nav.getByRole('button', { name: 'Playlists' }).click();
  await expect(nav.getByRole('link', { name: 'Night drive' })).toHaveCount(0);
  await nav.getByRole('link', { name: 'Recently Played' }).click();
  await expect(page).toHaveURL(/\/library#recent$/);
  await expect(page.getByRole('heading', { name: 'Recently played' })).toBeInViewport();
  await axe(page, 'signed-in shell');
});

test('detail pages: skeleton while loading, then a recoverable error with retry', async ({ page }) => {
  let failing = true; // (React StrictMode runs effects twice in dev, so count-based failures are unreliable)
  await page.route('**/api/albums/**', async (r) => { if (failing) return r.fulfill({ status: 500, json: { error: 'upstream exploded' } }); await new Promise((x) => setTimeout(x, 300)); return r.continue(); });
  await page.goto('/album/mock:album:1');
  await expect(page.getByRole('alert')).toContainText('upstream exploded');
  failing = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('status', { name: 'Loading' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Neon Orchard' })).toBeVisible();
});

test('no horizontal overflow at 320-1920 px, in both themes, with the new shell', async ({ page }) => {
  test.setTimeout(240_000); // 2 themes x 9 widths x 5 pages
  for (const theme of ['dark', 'light'] as const) {
    await page.addInitScript((t) => localStorage.setItem('freq.theme', t), theme);
    for (const w of [320, 375, 390, 430, 768, 1024, 1280, 1440, 1920]) {
      await page.setViewportSize({ width: w, height: 800 });
      for (const path of ['/', '/search?q=orchard', '/album/mock:album:1', '/local', '/credits']) {
        await page.goto(path); await page.locator('#main h1').first().waitFor();
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${theme} ${path} @${w}`).toBeLessThanOrEqual(0);
      }
    }
  }
});

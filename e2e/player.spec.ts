import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const play = async (page: Page) => {
  await page.goto('/album/mock:album:1');
  await page.getByRole('button', { name: /^Play .*/ }).nth(0).click();
  await expect(page.getByRole('contentinfo', { name: 'Player' }).getByRole('button', { name: 'Pause' })).toBeVisible();
};
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Now playing' });
const axe = async (page: Page) => (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);

test('mini-player expands into the full player and collapses back, with focus handled', async ({ page, browserName }) => {
  await play(page);
  await page.getByRole('button', { name: 'Expand player' }).click();
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page).getByRole('heading', { level: 2 })).toHaveText(/\S/);
  await expect(dialog(page).getByRole('button', { name: 'Close player' })).toBeFocused();
  expect(await axe(page)).toEqual([]);
  await page.screenshot({ path: 'e2e/screenshots/player-expanded.png' });
  await dialog(page).getByRole('button', { name: 'Pause' }).click();
  await expect(dialog(page).getByRole('button', { name: 'Play', exact: true })).toBeVisible();          // controls drive the same player
  if (browserName !== 'webkit') {   // Safari's default Tab order skips buttons entirely, so there is nothing to trap
    for (let i = 0; i < 12; i++) await page.keyboard.press('Tab');                         // focus stays inside the modal
    expect(await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toBeHidden();
  await expect(page.getByRole('button', { name: 'Expand player' })).toBeFocused();         // focus returns to where it came from
});

test('E toggles the expanded player; Lyrics switches it to the lyrics view and back', async ({ page }) => {
  await play(page);
  await page.keyboard.press('e'); await expect(dialog(page)).toBeVisible();
  await dialog(page).getByRole('button', { name: 'Lyrics', exact: true }).click();
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page).getByRole('region', { name: 'Lyrics' })).toBeVisible();
  await dialog(page).getByRole('button', { name: 'Lyrics', exact: true }).click();
  await expect(dialog(page).getByRole('region', { name: 'Lyrics' })).toHaveCount(0);
});

test('distraction-free mode: controls fade after a few idle seconds, wake on input, Esc steps out', async ({ page }) => {
  await play(page);
  await page.keyboard.press('f');
  await expect(dialog(page)).toHaveAttribute('data-focus', 'true');
  await expect(dialog(page)).toHaveAttribute('data-idle', 'true', { timeout: 6000 });
  await expect(dialog(page).getByRole('button', { name: 'Pause' })).toBeHidden();          // gone from view and from the a11y tree
  await expect(dialog(page).getByRole('heading', { level: 2 })).toBeVisible();             // the song stays on screen
  await page.screenshot({ path: 'e2e/screenshots/player-focus-idle.png' });
  await page.mouse.move(200, 200); await page.mouse.move(260, 240);
  await expect(dialog(page)).toHaveAttribute('data-idle', 'false');
  await expect(dialog(page).getByRole('button', { name: 'Pause' })).toBeVisible();
  expect(await axe(page)).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveAttribute('data-focus', 'false');
  await expect(dialog(page)).toBeVisible();                                                // first Esc leaves focus mode only
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toBeHidden();
});

test('album-derived theme: backdrop colors come from the artwork and stop moving under reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await play(page);
  await page.keyboard.press('e');
  const blobs = dialog(page).locator('.ly-backdrop i');
  await expect(blobs).toHaveCount(3);
  const colors = await blobs.evaluateAll((els) => els.map((e) => (e as HTMLElement).style.getPropertyValue('--c')));
  expect(colors.every((c) => /^(hsl|#)/.test(c))).toBe(true);
  expect(await blobs.first().evaluate((e) => getComputedStyle(e).animationName)).toBe('none');
  // and the mini-player carries the same palette as a hairline
  await page.keyboard.press('Escape');
  await expect(page.getByRole('contentinfo', { name: 'Player' }).locator('i[aria-hidden]')).toHaveCount(1);
});

test('phone: the expanded player fits the screen and stays accessible', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await play(page);
  await page.getByRole('button', { name: 'Expand player' }).click();
  await expect(dialog(page).getByRole('button', { name: 'Pause' })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(await axe(page)).toEqual([]);
  await page.screenshot({ path: 'e2e/screenshots/player-expanded-mobile.png' });
});

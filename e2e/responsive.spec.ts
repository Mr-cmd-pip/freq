import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const axe = async (page: Page, name: string) => {
  await page.waitForTimeout(700);
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`), name).toEqual([]);
};
const inView = async (page: Page, loc: ReturnType<Page['locator']>) => {
  const b = (await loc.boundingBox())!, v = page.viewportSize()!;
  expect(b.x).toBeGreaterThanOrEqual(-1); expect(b.y).toBeGreaterThanOrEqual(-1);
  expect(b.x + b.width).toBeLessThanOrEqual(v.width + 1); expect(b.y + b.height).toBeLessThanOrEqual(v.height + 1);
};
const search = async (page: Page) => { await page.goto('/search'); await page.getByLabel('Search songs, albums or artists').fill('signal'); await expect(page.getByRole('button', { name: /^More options for/ }).first()).toBeVisible(); };

test('phone: the track menu is a bottom sheet with a scrim; tapping outside or Escape closes it; items are 44px tall', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 760 });
  await search(page);
  await page.getByRole('button', { name: /^More options for/ }).first().click();
  const menu = page.getByRole('menu');
  await expect(menu).toBeVisible();
  const b = (await menu.boundingBox())!;
  expect(Math.round(b.y + b.height)).toBe(760);   // docked to the bottom edge
  expect(Math.round(b.width)).toBe(390);
  expect((await menu.getByRole('menuitem').first().boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await page.screenshot({ path: 'docs/screenshots/stage5/sheet-390.png' });
  await axe(page, 'bottom sheet');
  await page.mouse.click(195, 60);
  await expect(menu).toHaveCount(0);
  await page.getByRole('button', { name: /^More options for/ }).first().click();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
});

test('desktop: a menu near the bottom of a short window opens upward and stays on screen', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 520 });
  await search(page);
  const last = page.getByRole('button', { name: /^More options for/ }).last();
  await last.scrollIntoViewIfNeeded();
  await last.click();
  await inView(page, page.getByRole('menu'));
});

test('short landscape phone (844x390): full-screen player controls and lyrics/queue views fit without scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto('/album/mock:album:1'); await page.getByRole('button', { name: 'Play', exact: true }).first().click();
  await page.getByRole('button', { name: 'Expand player' }).click();
  const d = page.getByRole('dialog', { name: 'Now playing' });
  await page.waitForTimeout(800);
  await inView(page, d.getByRole('button', { name: 'Pause', exact: true }));
  await inView(page, d.getByRole('slider', { name: 'Seek' }));
  await page.screenshot({ path: 'docs/screenshots/stage5/landscape-cover.png' });
  await d.getByRole('button', { name: 'Lyrics', exact: true }).click();
  await page.waitForTimeout(800);
  await inView(page, d.getByRole('button', { name: 'Pause', exact: true }));
  await page.screenshot({ path: 'docs/screenshots/stage5/landscape-lyrics.png' });
  await d.getByRole('button', { name: 'Queue', exact: true }).click();
  await page.waitForTimeout(800);
  await inView(page, d.getByRole('region', { name: 'Queue' }));
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test('reduced motion: the full-screen player and queue switch without animated transforms', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/album/mock:album:1'); await page.getByRole('button', { name: 'Play', exact: true }).first().click();
  await page.getByRole('button', { name: 'Expand player' }).click();
  const d = page.getByRole('dialog', { name: 'Now playing' });
  await d.getByRole('button', { name: 'Queue', exact: true }).click();
  await expect(d.getByRole('region', { name: 'Queue' })).toBeVisible();
  expect(await d.getByRole('region', { name: 'Queue' }).evaluate((e) => getComputedStyle(e.parentElement!).transform)).toMatch(/^(none|matrix\(1, 0, 0, 1, 0, 0\))$/);
  const drift = await page.evaluate(() => [...document.querySelectorAll('.ly-backdrop i')].map((e) => getComputedStyle(e).animationName));
  expect(drift.every((n) => n === 'none'), `backdrop animation: ${drift}`).toBe(true);
});

test('only #main scrolls: the document itself never gets taller than the window (hidden sr-only text used to stretch it on phones)', async ({ page }) => {
  for (const [w, h] of [[390, 780], [1280, 800]] as const) {
    await page.setViewportSize({ width: w, height: h });
    for (const path of ['/', '/search?q=signal', '/album/mock:album:1']) {
      await page.goto(path); await page.waitForTimeout(800);
      expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight), `${path} @${w}`).toBeLessThanOrEqual(0);
    }
  }
});

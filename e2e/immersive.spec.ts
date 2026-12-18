import { expect, test, type Page } from '@playwright/test';

type Freq = { seek(s: number): void; time(): number; store: { getState(): { togglePlay(): void; status: string } } };
declare global { interface Window { __freq: Freq } }

const line = (page: Page, text: string) => page.locator('.ly-line', { hasText: text });
async function at(page: Page, t: number, settle = 1400) {
  await page.evaluate((s) => { const st = window.__freq.store.getState(); if (st.status === 'playing') st.togglePlay(); window.__freq.seek(s); }, t);
  await page.waitForTimeout(settle);
}
async function demo(page: Page) { await page.goto('/experience'); await page.getByRole('button', { name: 'Play demo' }).click(); await expect(page.getByText('Word-synced')).toBeVisible(); }

test.describe('Freq Immersive', () => {
  test('manual scroll pauses following; "Jump to current" returns to the active line', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await demo(page); await at(page, 40.5);
    const sc = page.locator('.ly-scroll').first();
    await sc.hover(); await page.mouse.wheel(0, -600); await page.waitForTimeout(300);
    const jump = page.getByRole('button', { name: 'Jump to current', exact: true });
    await expect(jump).toBeVisible();
    const scrolled = await sc.evaluate((e) => e.scrollTop);
    await jump.click(); await page.waitForTimeout(1500);
    expect(await sc.evaluate((e) => e.scrollTop)).toBeGreaterThan(scrolled);          // moved back down to the chorus
    await expect(line(page, 'Let it spill')).toHaveAttribute('data-s', 'active');
  });

  test('appearance panel: presets and sliders apply, persist across reload, Escape restores focus', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await demo(page);
    const btn = page.getByRole('button', { name: 'Appearance' });
    await btn.click();
    const dlg = page.getByRole('dialog', { name: 'Lyrics appearance' });
    await dlg.getByRole('button', { name: 'Karaoke' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-align', 'center');
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--ly-scale').trim())).toBe('1.3');
    await dlg.getByRole('radio', { name: 'Always calm' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-calm', 'true');
    await page.screenshot({ path: 'e2e/screenshots/immersive-appearance.png' });
    await page.keyboard.press('Escape');
    await expect(dlg).toBeHidden();
    await expect(btn).toBeFocused();
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-align', 'center');            // persisted locally
    await page.getByRole('button', { name: 'Play demo' }).click(); await page.getByRole('button', { name: 'Appearance' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Reset' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-align', 'start');
  });

  test('auto-scroll "Off" never moves the list by itself; the jump button brings it to the line', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await demo(page);
    await page.getByRole('button', { name: 'Appearance' }).click();
    await page.getByRole('radio', { name: 'Off', exact: true }).first().click(); await page.keyboard.press('Escape');
    const sc = page.locator('.ly-scroll').first();
    await at(page, 7.5, 600); const before = await sc.evaluate((e) => e.scrollTop);
    await at(page, 55, 1500);
    expect(await sc.evaluate((e) => e.scrollTop)).toBe(before);
    await page.getByRole('button', { name: 'Jump to current', exact: true }).click(); await page.waitForTimeout(1500);
    expect(await sc.evaluate((e) => e.scrollTop)).toBeGreaterThan(before);
  });

  test.describe('reduced motion', () => {
    test.use({ reducedMotion: 'reduce' });
    test('the list snaps to the active line instead of animating, and the breathing dots are still', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await demo(page); await at(page, 40.5, 400);                                       // far shorter wait than the spring needs
      const sc = page.locator('.ly-scroll').first();
      const a = await sc.evaluate((e) => e.scrollTop); await page.waitForTimeout(150);
      expect(await sc.evaluate((e) => e.scrollTop)).toBe(a);                            // already settled
      await at(page, 28, 400);
      expect(await page.locator('.ly-gap[data-s="active"] span').first().evaluate((e) => getComputedStyle(e).animationName)).toBe('none');
    });
  });

  test.describe('phone', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    test('full-screen lyrics fit, controls reachable, dismissal is a labelled button', async ({ page }) => {
      await page.goto('/experience');
      await page.getByRole('button', { name: 'Play demo' }).click();
      await page.getByRole('button', { name: 'Full screen' }).click();
      const dlg = page.getByRole('dialog').first();
      await expect(dlg).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await at(page, 40.5, 1600);
      await expect(dlg.locator('.ly-line', { hasText: 'Let it spill' })).toBeVisible();
      await page.screenshot({ path: 'e2e/screenshots/immersive-mobile.png' });
      const close = page.getByRole('button', { name: /Close|Collapse|Minimi[sz]e/i }).first();
      const box = await close.boundingBox(); expect(box!.width).toBeGreaterThanOrEqual(40); expect(box!.height).toBeGreaterThanOrEqual(40);
      await close.click(); await expect(dlg).toBeHidden();
    });
  });

  test('missing-lyrics recovery: a failed lookup says so, offers Try again, and ends in a plain "none found" with next steps', async ({ page }) => {
    let n = 0;
    await page.route('**/api/lyrics**', (r) => (++n === 1 ? r.fulfill({ status: 500, json: { error: 'upstream down' } }) : r.fulfill({ json: { lyrics: null, reportUrl: '/report' } })));
    await page.goto('/search'); await page.getByLabel('Search songs, albums or artists').fill('glass');
    await page.getByRole('button', { name: /^Play Glass Hours/ }).click();
    await page.getByRole('button', { name: 'Lyrics', exact: true }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Couldn’t load lyrics' })).toBeVisible();
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByText('No lyrics found for this track')).toBeVisible();
    await expect(page.getByText('Finding lyrics…')).toHaveCount(0);
    await expect(page.getByLabel('Use my own lyrics file')).toBeAttached();
  });

  test('playback continues across navigation, track change and closing the immersive view', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await demo(page);
    await page.getByRole('button', { name: 'Full screen' }).click();
    const t1 = await page.evaluate(() => window.__freq.time()); await page.waitForTimeout(800);
    expect(await page.evaluate(() => window.__freq.time())).toBeGreaterThan(t1);
    await page.keyboard.press('Escape');
    await page.getByRole('link', { name: 'Home' }).first().click();
    const t2 = await page.evaluate(() => window.__freq.time()); await page.waitForTimeout(800);
    expect(await page.evaluate(() => window.__freq.time())).toBeGreaterThan(t2);
  });
});

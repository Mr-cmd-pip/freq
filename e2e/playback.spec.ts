import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const axe = async (page: Page, name: string) => {
  await page.waitForTimeout(700);
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`), name).toEqual([]);
};
const player = (page: Page) => page.locator('footer[aria-label="Player"]');
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Now playing' });
const playAlbum = async (page: Page) => { await page.goto('/album/mock:album:1'); await page.getByRole('button', { name: 'Play', exact: true }).first().click(); await expect(player(page)).toContainText('Glass Hours'); };

test('mini player: left / center / right sections, like, mute, animated play-pause, full-screen button', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/login'); await page.getByRole('button', { name: 'Start as a demo listener' }).click(); await expect(page).not.toHaveURL(/login/);
  await playAlbum(page);
  const p = player(page);
  await expect(p.getByRole('button', { name: 'Like the current track' })).toBeVisible();
  await p.getByRole('button', { name: 'Like the current track' }).click();
  await expect(p.getByRole('button', { name: 'Unlike the current track' })).toBeVisible();
  await expect(p.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await p.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(p.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  await p.getByRole('button', { name: 'Play', exact: true }).click();
  await p.getByRole('button', { name: 'Mute', exact: true }).click();
  await expect(p.getByRole('slider', { name: 'Volume' })).toHaveValue('0');
  await expect(p.getByRole('button', { name: 'Unmute' })).toBeVisible();
  await page.keyboard.press('m');
  await expect(p.getByRole('slider', { name: 'Volume' })).not.toHaveValue('0'); // M restores the previous volume
  for (const name of ['Shuffle', 'Previous', 'Next']) await expect(p.getByRole('button', { name: new RegExp(`^${name}`) })).toBeVisible();
  await axe(page, 'mini player (dark)');
  await page.screenshot({ path: 'docs/screenshots/stage3/mini-desktop.png' });
  await p.getByRole('button', { name: 'Open full-screen player' }).click();
  await expect(dialog(page)).toBeVisible();
});

test('availability: an unplayable track is labelled as such in the player and says why; it never looks playable', async ({ page }) => {
  const t = { id: 'jamendo:9', provider: 'jamendo', title: 'Ghost Track', durationMs: 90000, artists: [{ name: 'Nobody' }], playback: { kind: 'none', reason: 'Jamendo has no stream for this track' }, attribution: { provider: 'jamendo', label: 'Jamendo' } };
  await page.route('**/api/search?**', (r) => r.fulfill({ json: { items: [t], errors: [] } }));
  await page.goto('/search?q=ghost');
  await page.getByRole('button', { name: /Play Ghost Track/ }).click();
  await expect(player(page).getByText('Unavailable')).toBeVisible();
  await expect(player(page).getByRole('status')).toContainText(/no stream|not playable/i);
});

test('queue: popover with Q, move/remove/clear without dragging, Escape closes; inline queue view in the full-screen player', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await playAlbum(page);
  await page.keyboard.press('q');
  const q = page.getByRole('complementary', { name: 'Queue' });
  await expect(q).toBeVisible();
  const titles = () => q.getByRole('button', { name: /^(Glass Hours|Slow Voltage|Night Bus Home)/ }).allInnerTexts().then((a) => a.map((s) => s.split('\n')[0]));
  await expect.poll(titles).toEqual(['Glass Hours', 'Slow Voltage', 'Night Bus Home']);
  await q.getByRole('button', { name: 'Move Night Bus Home up' }).click();
  await expect.poll(titles).toEqual(['Glass Hours', 'Night Bus Home', 'Slow Voltage']);
  await q.getByRole('button', { name: 'Remove Slow Voltage' }).click();
  await expect.poll(titles).toEqual(['Glass Hours', 'Night Bus Home']);
  await axe(page, 'queue popover');
  await q.getByRole('button', { name: 'Clear up next' }).click();
  await expect.poll(titles).toEqual(['Glass Hours']);
  await page.keyboard.press('Escape');
  await expect(q).toHaveCount(0);
  // inside the full-screen player the queue takes the lyrics column
  await page.goto('/album/mock:album:1'); await page.getByRole('button', { name: 'Play', exact: true }).first().click();
  await page.getByRole('button', { name: 'Expand player' }).click();
  const d = dialog(page);
  await d.getByRole('button', { name: 'Queue', exact: true }).click();
  await expect(d.getByRole('button', { name: 'Queue', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(d.getByRole('region', { name: 'Queue' })).toBeVisible();
  await d.getByRole('region', { name: 'Queue' }).getByRole('button', { name: /^Night Bus Home/ }).click(); // jump
  await expect(d.getByRole('heading', { name: 'Night Bus Home' })).toBeVisible();
  await d.getByRole('button', { name: 'Lyrics', exact: true }).click(); // switching views is exclusive
  await expect(d.getByRole('button', { name: 'Queue', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await expect(d.getByRole('region', { name: 'Lyrics' })).toBeVisible();
  await axe(page, 'full-screen lyrics');
});

test('full-screen player without lyrics: says so plainly and uses the space for the queue (not an empty half screen)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.route('**/api/lyrics?**', (r) => r.fulfill({ json: { lyrics: null, reportUrl: '/report' } }));
  await playAlbum(page);
  await page.getByRole('button', { name: 'Expand player' }).click();
  await dialog(page).getByRole('button', { name: 'Lyrics', exact: true }).click();
  await expect(dialog(page).getByText('No lyrics found for this track')).toBeVisible();
  await expect(dialog(page).getByRole('region', { name: 'Queue' })).toBeVisible();
  await expect(dialog(page).getByRole('region', { name: 'Lyrics' })).toHaveCount(0);
  await page.waitForTimeout(900); // let the shared-element transition settle
  await page.screenshot({ path: 'docs/screenshots/stage3/expanded-no-lyrics.png' });
  await axe(page, 'no-lyrics layout');
});

test('phones (320 / 390): mini player and full-screen header fit, controls are at least 40px, lyrics and playback stay reachable', async ({ page }) => {
  for (const w of [320, 390]) {
    await page.setViewportSize({ width: w, height: 760 });
    await playAlbum(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `mini @${w}`).toBeLessThanOrEqual(0);
    const p = player(page);
    for (const b of [p.getByRole('button', { name: 'Pause', exact: true }), p.getByRole('button', { name: 'Next' }), p.getByRole('button', { name: 'Lyrics', exact: true })]) {
      const box = (await b.boundingBox())!; expect(box.width, `${w}px`).toBeGreaterThanOrEqual(40); expect(box.height).toBeGreaterThanOrEqual(40);
    }
    await expect(p.getByRole('button', { name: 'Expand player' })).toBeVisible();
    await p.getByRole('button', { name: 'Expand player' }).click();
    const d = dialog(page);
    for (const n of ['Lyrics', 'Queue', 'Focus mode', 'Full screen']) await expect(d.getByRole('button', { name: n, exact: true })).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `expanded @${w}`).toBeLessThanOrEqual(0);
    if (w === 390) { await page.waitForTimeout(900); await page.screenshot({ path: 'docs/screenshots/stage3/expanded-390.png' }); }
    await page.keyboard.press('Escape');
  }
});

test('light theme: mini player, queue popover and full-screen player pass axe; the full-screen player stays dark', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('freq.theme', 'light'));
  await page.setViewportSize({ width: 1280, height: 800 });
  await playAlbum(page);
  await axe(page, 'light mini player');
  await page.screenshot({ path: 'docs/screenshots/stage3/mini-light.png' });
  await page.getByRole('button', { name: 'Queue', exact: true }).click();
  await axe(page, 'light queue popover');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Expand player' }).click();
  await expect(dialog(page)).toHaveAttribute('data-theme', 'dark');
  await axe(page, 'full-screen from light');
});

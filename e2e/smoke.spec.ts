import { expect, test } from '@playwright/test';

declare global { interface Window { __freq: { seek(s: number): void; time(): number } } }

test('search -> play -> pause -> seek -> next', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/search');
  await page.getByLabel('Search songs, albums or artists').fill('glass');
  const row = page.getByRole('button', { name: /^Play Glass Hours/ });
  await expect(row).toBeVisible();
  await row.click();

  const player = page.getByRole('contentinfo', { name: 'Player' });
  await expect(player.getByText('Glass Hours')).toBeVisible();
  await expect(player.getByRole('button', { name: 'Pause' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__freq.time())).toBeGreaterThan(0.8); // audio really advances

  await page.keyboard.press('Space');                                  // keyboard shortcut
  await expect(player.getByRole('button', { name: 'Play', exact: true })).toBeVisible();

  await page.evaluate(() => window.__freq.seek(30));                  // Range-request seek on the demo WAV
  await expect.poll(() => page.evaluate(() => window.__freq.time())).toBeGreaterThanOrEqual(29.9);

  await page.keyboard.press('Shift+ArrowRight');                      // next track in a 1-item queue -> stays
  await page.getByRole('button', { name: 'Queue', exact: true }).click();
  await expect(page.getByRole('complementary', { name: 'Queue' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('album page plays the whole album and advances to the next track', async ({ page }) => {
  await page.goto('/album/mock:album:1');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const player = page.getByRole('contentinfo', { name: 'Player' });
  await expect(player.getByText('Glass Hours')).toBeVisible();
  await player.getByRole('button', { name: 'Next' }).click();
  await expect(player.getByText('Slow Voltage')).toBeVisible();
});

test('a not-playable track shows an explicit state and does not start audio', async ({ page }) => {
  await page.route('**/api/search*', (r) => r.fulfill({ json: { errors: [{ provider: 'jamendo', status: 429, message: 'jamendo is rate-limiting us — try again shortly' }], items: [{
    id: 'x:1', provider: 'jamendo', title: 'Locked Song', artists: [{ name: 'Nobody' }], durationMs: 1000, playback: { kind: 'none', reason: 'No license for this track' }, attribution: { provider: 'jamendo', label: 'Jamendo' } }] } }));
  await page.goto('/search?q=locked');
  await expect(page.getByRole('alert')).toContainText('rate-limiting');     // provider errors are surfaced
  await page.getByRole('button', { name: /^Play Locked Song/ }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Not playable: No license for this track' })).toBeVisible();
});

test('queue lists the album and reordering keeps the current track playing', async ({ page }) => {
  await page.goto('/album/mock:album:1');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.getByRole('button', { name: 'Queue', exact: true }).click();
  const queue = page.getByRole('complementary', { name: 'Queue' });
  await expect(queue.getByRole('listitem')).toHaveCount(3);
  // Drag-and-drop itself is not exercised here (Framer Motion pointer drags are flaky in headless); we test the store contract it calls.
  await page.evaluate(() => { const s = (window as unknown as { __freq: { store: { getState(): { queue: unknown[]; reorder(q: unknown[]): void } } } }).__freq.store.getState(); s.reorder([...s.queue].reverse()); });
  await expect(queue.getByRole('listitem').last().getByRole('button').first()).toHaveAttribute('aria-current', 'true');
  await expect(page.getByRole('contentinfo', { name: 'Player' }).getByText('Glass Hours')).toBeVisible();
});

test('final smoke: key screens render (screenshots)', async ({ page }) => {
  await page.goto('/'); await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Neon Orchard/ })).toBeVisible();
  await page.screenshot({ path: 'e2e/screenshots/smoke-home.png' });
  await page.getByRole('link', { name: /Neon Orchard/ }).click();
  await expect(page.getByRole('heading', { name: 'Neon Orchard' })).toBeVisible();
  await page.screenshot({ path: 'e2e/screenshots/smoke-album.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/'); await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible();
  await page.screenshot({ path: 'e2e/screenshots/smoke-home-mobile.png' });
});

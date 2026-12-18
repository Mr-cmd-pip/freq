import { expect, test } from '@playwright/test';

// Runs against `vite build` + `vite preview` (production bundle), because the service worker is production-only.
test('manifest is valid and its icons load', async ({ page, request }) => {
  await page.goto('/');
  const href = await page.locator('link[rel=manifest]').getAttribute('href');
  const m = await (await request.get(href!)).json();
  expect(m).toMatchObject({ name: 'Freq', display: 'standalone', start_url: '/' });
  expect(m.icons.some((i: { sizes: string }) => i.sizes === '512x512')).toBe(true);
  expect(m.icons.some((i: { purpose?: string }) => i.purpose === 'maskable')).toBe(true);
  for (const i of m.icons) expect((await request.get(i.src)).ok(), i.src).toBe(true);
});

test('service worker takes control, and the app shell opens offline with a clear banner', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();                                                    // now controlled
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible();
  await expect.poll(() => page.evaluate(async () => (await (await caches.open('freq-assets-v2')).keys()).length)).toBeGreaterThan(1); // JS + CSS cached

  await context.setOffline(true);
  await page.goto('/search');                                             // a deep link, served from the cached shell
  await expect(page.getByLabel('Search songs, albums or artists')).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'offline' })).toBeVisible();
  await page.getByLabel('Search songs, albums or artists').fill('glass');
  await expect(page.getByRole('alert')).toContainText('Can’t reach the server');                    // API failure is shown, not swallowed
  await page.screenshot({ path: 'e2e/screenshots/offline-shell.png' });
  await context.setOffline(false);
});

test('the service worker never caches API responses', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.getByRole('heading', { name: 'Home' }).waitFor();
  const cached = await page.evaluate(async () => (await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).map((r) => new URL(r.url).pathname)))).flat());
  expect(cached.length).toBeGreaterThan(0);
  expect(cached.filter((p) => p.startsWith('/api/'))).toEqual([]);
});

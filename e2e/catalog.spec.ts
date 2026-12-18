import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const shot = (page: Page, n: string) => page.screenshot({ path: `docs/screenshots/phase2-after/${n}.png` });
const att = (provider: string, label: string, url?: string, license?: string) => ({ provider, label, url, license });
const trk = (id: string, provider: string, title: string, kind: 'full' | 'none', url?: string) => ({
  id, provider, title, artists: [{ name: 'Test Signal' }], durationMs: 100_000,
  playback: kind === 'full' ? { kind, url: '/audio/x.mp3' } : { kind, reason: 'Not streamable here' }, attribution: att(provider, provider === 'jamendo' ? 'Jamendo' : 'Metadata source', url, 'CC BY-NC-SA 3.0') });

test.beforeEach(async ({ page }) => {
  await page.route('**/api/providers', (r) => r.fulfill({ json: { offlineDemo: false, providers: [att('jamendo', 'Jamendo'), att('audius', 'Audius')], status: [] } }));
});

test('search: a provider outage is explained, the others still answer, and status shows on the filter chip', async ({ page }) => {
  await page.route('**/api/search?**', (r) => r.fulfill({ json: {
    items: [trk('jamendo:1', 'jamendo', 'Glass Hours', 'full', 'https://www.jamendo.com/track/1/glass-hours'), trk('jamendo:2', 'jamendo', 'Glass Hours (Live)', 'none')],
    errors: [{ provider: 'audius', code: 'rate_limited', status: 429, retryAfterMs: 20_000, message: 'audius is rate-limiting us, try again shortly' }],
    providers: [{ provider: 'jamendo', label: 'Jamendo', state: 'ok', playback: 'full' }, { provider: 'audius', label: 'Audius', state: 'down', playback: 'full', retryAfterMs: 20_000 }] } }));
  await page.goto('/search?q=glass');
  const banner = page.getByRole('alert');
  await expect(banner).toContainText('rate-limiting us');
  await expect(banner).toContainText('Try again in about 20 s');
  await expect(banner).toContainText('The other sources are unaffected');
  await expect(page.getByRole('button', { name: /Audius.*unavailable right now/ })).toBeVisible();   // status is text for assistive tech, not only a colored dot
  await expect(page.getByRole('list', { name: 'Tracks' }).getByRole('listitem')).toHaveCount(2);
  await shot(page, 'search-provider-outage');
  expect(((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations)).toEqual([]);
});

test('search: saved results while a provider is failing are labelled as saved, not as an error with nothing to show', async ({ page }) => {
  await page.route('**/api/search?**', (r) => r.fulfill({ json: { items: [trk('jamendo:1', 'jamendo', 'Glass Hours', 'full')], errors: [{ provider: 'jamendo', code: 'unavailable', stale: true, message: 'Jamendo is not responding; showing saved results' }] } }));
  await page.goto('/search?q=glass');
  await expect(page.getByRole('alert')).toContainText('showing saved results');
  await expect(page.getByRole('alert')).not.toContainText('unaffected');
});

test('a metadata-only result offers no play-looking queue actions, says why, and links to its source; playable ones link back to the provider', async ({ page }) => {
  await page.route('**/api/search?**', (r) => r.fulfill({ json: { items: [trk('jamendo:1', 'jamendo', 'Glass Hours', 'full', 'https://www.jamendo.com/track/1/x'), trk('audius:2', 'audius', 'Glass Hours (Live)', 'none', 'https://audius.co/a/b')], errors: [] } }));
  await page.goto('/search?q=glass');
  const rows = page.getByRole('list', { name: 'Tracks' }).getByRole('listitem');
  await expect(rows.nth(1)).toContainText('Glass Hours (Live)');
  await rows.nth(1).getByRole('button', { name: /More options/ }).click();
  const menu = page.getByRole('menu');
  await expect(menu.getByRole('menuitem', { name: 'Add to queue' })).toHaveCount(0);    // nothing playable to queue
  await expect(menu.getByRole('menuitem', { name: 'Play next' })).toHaveCount(0);
  await expect(menu.getByRole('menuitem', { name: /Open on/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await rows.nth(0).getByRole('button', { name: /More options/ }).click();
  await expect(page.getByRole('menu').getByRole('menuitem', { name: 'Open on Jamendo' })).toBeVisible();
  await expect(page.getByRole('menu').getByRole('menuitem', { name: 'Add to queue' })).toBeVisible();
  await shot(page, 'track-menu-open-on-source');
});

test('only http(s) attribution links are offered (a javascript: URL from an upstream API is never opened)', async ({ page }) => {
  await page.route('**/api/search?**', (r) => r.fulfill({ json: { items: [trk('jamendo:1', 'jamendo', 'Glass Hours', 'full', 'javascript:alert(1)')], errors: [] } }));
  await page.goto('/search?q=glass');
  await page.getByRole('list', { name: 'Tracks' }).getByRole('button', { name: /More options/ }).click();
  await expect(page.getByRole('menu').getByRole('menuitem', { name: /Open on/ })).toHaveCount(0);
});

test('a metadata-only top result has no play button and says why', async ({ page }) => {
  await page.route('**/api/search?**', (r) => r.fulfill({ json: { items: [trk('audius:2', 'audius', 'Glass Hours', 'none', 'https://audius.co/a/b')], errors: [] } }));
  await page.goto('/search?q=glass');
  await expect(page.getByRole('button', { name: /Play top result/ })).toHaveCount(0);
  await expect(page.locator('#main').getByText('Not streamable here').first()).toBeVisible();
});

test('a cover image that fails to load falls back to the placeholder instead of a blank box', async ({ page }) => {
  await page.route('https://covers.test/**', (r) => r.fulfill({ status: 500, body: 'nope' }));
  await page.route('**/api/search?**', (r) => r.fulfill({ json: { items: [{ ...trk('jamendo:1', 'jamendo', 'Glass Hours', 'full'), artworkUrl: 'https://covers.test/a.jpg' }], errors: [] } }));
  await page.goto('/search?q=glass');
  const row = page.getByRole('list', { name: 'Tracks' }).getByRole('listitem').first();
  await expect(row).toContainText('Glass Hours');
  await expect(row.locator('img')).toHaveCount(0);   // the broken <img> was replaced
  await expect(row.locator('[aria-hidden="true"]').first()).toBeVisible();
});

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const axe = async (page: Page) => (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);

test('empty Home (what a signed-out visitor sees with no catalog) offers real ways to start', async ({ page }) => {
  await page.route('**/api/home', (r) => r.fulfill({ json: { shelves: [], errors: [] } }));
  await page.route('**/api/config', (r) => r.fulfill({ json: { spotify: { clientId: 'x', redirectUri: 'http://127.0.0.1:5173/spotify/callback' }, demo: false } }));
  await page.goto('/');
  const start = page.getByRole('region', { name: 'Start listening' });
  await expect(start.getByRole('link', { name: /Play your own files/ })).toHaveAttribute('href', '/local');
  await expect(start.getByRole('link', { name: /Sign in with Spotify/ })).toHaveAttribute('href', '/login');
  expect(await axe(page)).toEqual([]);
  await page.screenshot({ path: 'e2e/screenshots/polish-home-empty.png' });
  await start.getByRole('link', { name: /Play your own files/ }).click();
  await expect(page.getByRole('heading', { name: 'Local files' })).toBeVisible();
});

test('search says why it is empty when no source is connected, instead of "0 results"', async ({ page }) => {
  await page.route('**/api/providers', (r) => r.fulfill({ json: { offlineDemo: false, providers: [] } }));
  await page.route('**/api/search*', (r) => r.fulfill({ json: { items: [], errors: [] } }));
  await page.goto('/search?q=anything');
  await expect(page.getByText('No music sources are connected right now.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'play your own files' })).toBeVisible();
  await expect(page.getByText('0 results')).toHaveCount(0);
  expect(await axe(page)).toEqual([]);
});

test('album page: no repeated artist/album columns, a summary line, aligned actions; not found has a proper page', async ({ page }) => {
  await page.goto('/album/mock:album:1');
  await expect(page.getByRole('heading', { name: 'Neon Orchard' })).toBeVisible();
  await expect(page.getByText('3 songs, 3 min')).toBeVisible();
  const rows = page.getByRole('list', { name: 'Tracks' });
  await expect(rows.getByRole('link', { name: 'Album' })).toHaveCount(0);
  const play = await page.getByRole('button', { name: 'Play', exact: true }).boundingBox(), save = await page.getByRole('button', { name: /Save album/ }).boundingBox();
  expect(Math.abs(play!.height - save!.height)).toBeLessThan(1);
  expect(await axe(page)).toEqual([]);
  await page.goto('/definitely-not-a-page');
  await expect(page.getByRole('heading', { name: 'Nothing here' })).toBeVisible();
});

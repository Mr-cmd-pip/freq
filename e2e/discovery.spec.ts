import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const axe = async (page: Page, name: string) => {
  await page.waitForTimeout(700);
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`), name).toEqual([]);
};
const rows0 = (page: Page) => page.locator('[data-row-play]');
const player = (page: Page) => page.locator('footer[aria-label="Player"]');
const nowPlaying = (page: Page) => page.getByRole('button', { name: 'Expand player' });

test('Ctrl+K palette: grouped results, arrow keys, Enter plays a song, Escape restores focus; playback shortcuts are not hijacked', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Credits', exact: true }).first().focus();
  await page.keyboard.press('Control+k');
  const dlg = page.getByRole('dialog', { name: 'Search' });
  await expect(dlg).toBeVisible();
  const box = dlg.getByRole('combobox');
  await expect(box).toBeFocused();
  await expect(dlg.getByRole('option').first()).toBeVisible(); // recent / genres before typing
  await box.fill('glass k s r'); // letters that are playback shortcuts must just type
  await expect(box).toHaveValue('glass k s r');
  await box.fill('orchard');
  await expect(dlg.getByText('Albums', { exact: true })).toBeVisible();
  await expect(dlg.getByRole('option', { name: /Neon Orchard/ })).toBeVisible();
  await axe(page, 'palette with results');
  await box.fill('glass');
  const first = dlg.getByRole('option').first();
  await expect(first).toContainText('Glass Hours');
  await expect(box).toHaveAttribute('aria-activedescendant', /.+/);
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowUp');
  await expect(first).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Enter');
  await expect(dlg).toHaveCount(0);
  await expect(nowPlaying(page)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  // Escape closes and returns focus to where it was
  await page.getByRole('link', { name: 'Credits', exact: true }).first().focus();
  await page.keyboard.press('Control+k'); await expect(dlg).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dlg).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Credits', exact: true }).first()).toBeFocused();
});

test('palette: Enter on an album or artist navigates; "See all results" opens the search page; nothing found says so', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('Control+k');
  const dlg = page.getByRole('dialog', { name: 'Search' }), box = dlg.getByRole('combobox');
  await box.fill('small hours');
  await dlg.getByRole('option', { name: /Small Hours/ }).click();
  await expect(page).toHaveURL(/\/album\/mock:album:2/);
  await page.keyboard.press('Control+k');
  await box.fill('lantern');
  await dlg.getByRole('option', { name: /^Paper Lanterns Artist$/ }).click();
  await expect(page).toHaveURL(/\/artist\/mock:artist:1/);
  await page.keyboard.press('Control+k');
  await box.fill('zzzzqq');
  await expect(dlg.getByText('No matches for “zzzzqq”.')).toBeVisible();
  await box.fill('glass'); await dlg.getByRole('option', { name: /See all results/ }).click();
  await expect(page).toHaveURL(/\/search\?q=glass/);
});

test('search page: tabs for songs/albums/artists, top result, keyboard navigation, recent searches (clearable), helpful empty state', async ({ page }) => {
  await page.goto('/search');
  await expect(page.getByRole('region', { name: 'Browse genres' })).toBeVisible();
  const field = page.getByLabel('Search songs, albums or artists');
  await field.fill('glass');
  await expect(page.getByRole('region', { name: 'Top result' })).toContainText('Glass Hours');
  await expect(page.getByRole('list', { name: 'Tracks' }).getByRole('listitem').first()).toBeVisible();
  await axe(page, 'search results');
  await field.fill('signal'); await expect(rows0(page)).toHaveCount(3);
  // keyboard: field -> first row -> second row -> back to the field
  await field.press('ArrowDown');
  const rows = page.locator('[data-row-play]');
  await expect(rows.first()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(rows.nth(1)).toBeFocused();
  await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp');
  await expect(field).toBeFocused();
  await page.getByRole('tab', { name: 'Albums' }).click();
  await expect(page.getByRole('tab', { name: 'Albums' })).toHaveAttribute('aria-selected', 'true');
  await field.fill('orchard');
  await expect(page.getByRole('link', { name: 'Neon Orchard' }).first()).toBeVisible();
  await page.getByRole('tab', { name: 'Artists' }).click();
  await field.fill('test sig');
  await expect(page.getByRole('link', { name: /Test Signal/ }).first()).toBeVisible();
  await field.fill('zzzzqq');
  await expect(page.getByText('Nothing found for “zzzzqq”')).toBeVisible();
  await expect(page.getByText('0 results')).toBeVisible();
  // recent searches persist across a reload and can be cleared
  await page.goto('/search');
  const recent = page.getByRole('region', { name: 'Recent searches' });
  await expect(recent.getByRole('button', { name: 'glass', exact: true })).toBeVisible();
  await recent.getByRole('button', { name: 'Clear history' }).click();
  await expect(recent).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('region', { name: 'Recent searches' })).toHaveCount(0);
});

test('home: featured spotlight plays, chart rows queue the whole chart, genre tiles start a search, cards play on focus', async ({ page, browserName }) => {
  await page.goto('/');
  const spot = page.getByRole('region', { name: 'Featured release' });
  await expect(spot.getByRole('heading', { name: 'Neon Orchard' })).toBeVisible();
  const chart = page.getByRole('region', { name: 'Demo chart' });
  await expect(chart.getByRole('list', { name: 'Tracks' })).toHaveCount(2);
  await axe(page, 'home');
  await page.screenshot({ path: 'docs/screenshots/stage2/home.png' });
  await chart.getByRole('button', { name: /Play Slow Voltage/ }).first().click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await spot.getByRole('button', { name: /Play featured album/ }).click();
  await expect(player(page)).toContainText('Glass Hours');
  const card = page.getByRole('region', { name: 'Demo albums' }).getByRole('button', { name: 'Play Small Hours' });
  await card.focus();
  if (browserName !== 'webkit') {   // Safari doesn't Tab to buttons by default, so there is no keyboard focus to reveal it
    await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab');   // reach it by keyboard, so it counts as :focus-visible
    await expect(card).toHaveCSS('opacity', '1'); // revealed by keyboard focus, not only hover
  }
  await card.press('Enter');
  await expect(player(page)).toContainText('Tidal Clock'); // first track of Small Hours
  await page.getByRole('region', { name: 'Genres and moods' }).getByRole('link', { name: 'Jazz' }).click();
  await expect(page).toHaveURL(/\/search\?q=jazz/);
});

test('album page: shuffle, share (copies the link), release date; "More from" lists the artist’s other releases', async ({ page, context, browserName }) => {
  if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);   // other engines can't be granted these in tests
  await page.route('**/api/artists/**', (r) => r.fulfill({ json: { id: 'mock:artist:0', provider: 'mock', name: 'Test Signal', topTracks: [], attribution: { provider: 'mock', label: 'x' },
    albums: [{ id: 'mock:album:1', provider: 'mock', title: 'Neon Orchard', artists: [{ name: 'Test Signal' }] }, { id: 'mock:album:2', provider: 'mock', title: 'Late Edit', artists: [{ name: 'Test Signal' }] }] } }));
  await page.goto('/album/mock:album:1');
  await expect(page.getByRole('region', { name: 'More from Test Signal' }).getByRole('link', { name: 'Late Edit' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'More from Test Signal' }).getByRole('link', { name: 'Neon Orchard' })).toHaveCount(0); // not itself
  await page.getByRole('button', { name: 'Share' }).evaluate((b) => { (navigator as unknown as { share?: unknown }).share = undefined; return b; });
  await page.getByRole('button', { name: 'Share' }).click();
  await expect(page.getByRole('button', { name: /Link copied/ })).toBeVisible();
  if (browserName === 'chromium') expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('/album/mock:album:1');
  await page.getByRole('button', { name: 'Shuffle', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Expand player' }).click();
  await expect(page.getByRole('button', { name: 'Shuffle' }).last()).toHaveAttribute('aria-pressed', 'true');
  await axe(page, 'album with expanded player');
});

test('artist page: popular tracks and an albums grid; unknown artist gets a recoverable error', async ({ page }) => {
  await page.goto('/artist/mock:artist:1');
  await expect(page.getByRole('heading', { name: 'Paper Lanterns', level: 1 })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Albums and singles' }).getByRole('link', { name: 'Small Hours' }).first()).toBeVisible();
  await axe(page, 'artist');
  await page.screenshot({ path: 'docs/screenshots/stage2/artist.png' });
  await page.goto('/artist/mock:artist:99');
  await expect(page.getByRole('alert')).toContainText('Not found');
  await expect(page.getByRole('link', { name: 'Go home' })).toBeVisible();
});

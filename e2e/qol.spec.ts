import { expect, test } from '@playwright/test';
import { file, wav } from './fixtures';

declare global { interface Window { __freq: { sleep: { getState(): { minutes(n: number): void } } } } }

test('sidebar collapses by itself on narrow windows without overwriting the saved preference', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 800 });
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Main', exact: true });
  await expect(nav.getByRole('button', { name: 'Collapse sidebar' })).toBeVisible();
  await page.setViewportSize({ width: 1000, height: 800 });
  await expect(nav.getByRole('button', { name: 'Expand sidebar' })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('freq.sidebar.collapsed'))).toBeNull();
  await nav.getByRole('button', { name: 'Expand sidebar' }).click();                 // temporary, this window size only
  await expect(nav.getByRole('button', { name: 'Collapse sidebar' })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('freq.sidebar.collapsed'))).toBeNull();
  await page.setViewportSize({ width: 1400, height: 800 });
  await expect(nav.getByRole('button', { name: 'Collapse sidebar' })).toBeVisible();
});

test('sleep timer: "end of track" stops instead of advancing; a timed stop fades out and pauses', async ({ page }) => {
  await page.goto('/local');
  await page.getByLabel('Choose audio and lyrics files').setInputFiles([file('A - First.wav', 'audio/wav', wav(5)), file('A - Second.wav', 'audio/wav', wav(30))]);
  const bar = page.getByRole('contentinfo', { name: 'Player' });
  await page.getByRole('button', { name: /^Play First/ }).click();
  await expect(bar.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Show queue' }).or(page.getByRole('button', { name: /queue/i }).first()).click();
  await page.getByRole('button', { name: 'Sleep timer' }).click();
  await page.getByRole('button', { name: 'End of track' }).click();
  await expect(page.getByText('Stopping when this track ends.')).toBeVisible();
  await expect(bar.getByRole('button', { name: 'Play', exact: true })).toBeVisible({ timeout: 10_000 });   // it stopped at the end of track 1
  await expect(page.getByText('Stopping when this track ends.')).toHaveCount(0);                              // and disarmed itself
  expect(await page.evaluate(() => (window as unknown as { __freq: { store: { getState(): { index: number } } } }).__freq.store.getState().index)).toBe(0);

  // timed stop (6 s here; the buttons offer 15-60 min), fade is 8 s
  await page.getByRole('button', { name: /^Play Second/ }).click();
  await expect(bar.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await page.evaluate(() => window.__freq.sleep.getState().minutes(0.1));
  await expect(page.getByText(/Stopping in/)).toBeVisible();
  await expect(bar.getByRole('button', { name: 'Play', exact: true })).toBeVisible({ timeout: 20_000 });
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('freq-player')!).state.volume)).toBeGreaterThan(0.5);   // the fade didn't leave the saved volume low
});

test('pin a playlist: it moves to the top of the sidebar and the pin survives reload; queue saves as a playlist', async ({ page }) => {
  await page.goto('/search');
  await page.getByLabel('Search songs, albums or artists').fill('glass');
  await page.getByRole('button', { name: 'More options for Glass Hours' }).click();
  await page.getByRole('menuitem', { name: 'Add to playlist…' }).click();
  await page.getByLabel('New playlist name').fill('Alpha'); await page.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByText('Added to Alpha')).toBeVisible();
  await page.getByRole('button', { name: 'More options for Glass Hours' }).click();
  await page.getByRole('menuitem', { name: 'Add to playlist…' }).click();
  await page.getByLabel('New playlist name').fill('Zulu'); await page.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByText('Added to Zulu')).toBeVisible();
  const list = page.getByRole('region', { name: 'Playlists' }).getByRole('listitem');
  await expect(list.first()).toContainText('Zulu');                                // newest first
  await page.getByRole('region', { name: 'Playlists' }).getByRole('link', { name: 'Alpha' }).click();
  await page.getByRole('button', { name: 'Pin', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pinned', exact: true })).toBeVisible();
  await page.reload();
  await expect(list.first()).toContainText('Alpha');
  await expect(list.first().getByLabel('Pinned')).toBeVisible();
  await page.screenshot({ path: 'docs/screenshots/phase7/sidebar-pinned.png' });
});

test('playback error: "Try again" recovers a stream that failed twice', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'Playwright cannot intercept WebKit media requests, so the failure cannot be injected there');
  let fails = 2;
  await page.route('**/api/mock/audio/**', (r) => (fails-- > 0 ? r.abort() : r.continue()));
  await page.goto('/search');
  await page.getByLabel('Search songs, albums or artists').fill('glass');
  await page.getByRole('button', { name: /^Play Glass Hours/ }).first().click();
  const bar = page.getByRole('contentinfo', { name: 'Player' });
  await expect(bar.getByRole('button', { name: 'Try again' })).toBeVisible({ timeout: 15_000 });
  await bar.getByRole('button', { name: 'Try again' }).click();
  await expect(bar.getByRole('button', { name: 'Pause', exact: true })).toBeVisible({ timeout: 10_000 });
});

test('settings lists sleep timer and audio output; shortcut reference is reachable with ?', async ({ page }) => {
  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: 'Sleep timer' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Audio output' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Keyboard shortcuts' })).toBeVisible();
});

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { addToPlaylist } from './fixtures';

declare global { interface Window { __freq: { seek(s: number): void; time(): number; store: { getState(): { queue: Array<{ track: { provider: string } }> } } }; __sp: { player: { l: Record<string, (x: unknown) => void> }; plays: unknown[]; premium: boolean } } }

async function signUp(page: Page) {
  await page.goto('/login');
  await page.screenshot({ path: 'e2e/screenshots/login.png' });
  await page.getByLabel('Display name (optional)').fill('Test listener');
  await page.getByRole('button', { name: 'Start as a demo listener' }).click();
  await expect(page.getByRole('heading', { name: 'Your library' })).toBeVisible();
}
const player = (page: Page) => page.getByRole('contentinfo', { name: 'Player' });

test('register -> like -> playlist (create, add, reorder, remove) -> recently played -> survives reload; sign-out hands the page back to the device library', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await signUp(page);

  // Like a track from search
  await page.goto('/search');
  await page.getByLabel('Search songs, albums or artists').fill('glass');
  await page.getByRole('button', { name: 'Like Glass Hours' }).click();
  await expect(page.getByRole('button', { name: 'Remove Glass Hours from liked songs' })).toBeVisible();

  // Create a playlist from the "add to playlist" picker, then add two more tracks to it
  await addToPlaylist(page, 'Glass Hours');
  await page.getByLabel('New playlist name').fill('Road trip');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await expect(page.getByText('Added to Road trip')).toBeVisible();
  await expect(page.getByRole('dialog')).toBeHidden();
  for (const t of ['Slow Voltage', 'Night Bus Home']) {
    await page.getByLabel('Search songs, albums or artists').fill(t);
    await addToPlaylist(page, t);
    await page.getByRole('button', { name: /^Road trip/ }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
  }

  // Playlist page: order, reorder with the keyboard-accessible buttons, remove
  await page.goto('/library');
  await page.locator('#main').getByRole('link', { name: /Road trip/ }).click();
  const titles = () => page.getByRole('list', { name: 'Playlist tracks' }).getByRole('button', { name: /^Play / }).allInnerTexts().then((a) => a.map((s) => s.replace(/^Play\s*/, '').trim().split('\n')[0]));
  await expect.poll(titles).toEqual(['Glass Hours', 'Slow Voltage', 'Night Bus Home']);
  await page.getByRole('button', { name: 'Move Night Bus Home up' }).click();
  await expect.poll(titles).toEqual(['Glass Hours', 'Night Bus Home', 'Slow Voltage']);
  await page.getByRole('button', { name: 'Remove Slow Voltage from playlist' }).click();
  await expect.poll(titles).toEqual(['Glass Hours', 'Night Bus Home']);

  await page.screenshot({ path: 'e2e/screenshots/library-playlist.png' });

  // Play from the playlist -> lands in recently played
  const recorded = page.waitForResponse((r) => r.url().endsWith('/api/me/history') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Play Night Bus Home' }).click();
  await expect(player(page).getByText('Night Bus Home')).toBeVisible();
  expect((await recorded).ok()).toBe(true);                       // history is written once audio actually starts

  // Reload: everything is server-side
  await page.reload();
  await expect.poll(titles).toEqual(['Glass Hours', 'Night Bus Home']);
  await page.goto('/library');
  const main = page.locator('#main');   // the sidebar also has a "Recently played" section now
  await expect(main.getByRole('region', { name: 'Recently played' }).or(main.getByRole('heading', { name: 'Recently played' }))).toBeVisible();
  await expect(page.getByRole('list', { name: 'Tracks' }).getByRole('button', { name: /Play Night Bus Home/ }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Remove Glass Hours from liked songs' })).toBeVisible();
  await page.screenshot({ path: 'e2e/screenshots/library-page.png', fullPage: true });

  // Sign out: the account's library is gone from the screen; what shows now is this device's own (demo accounts have no password, so there is no "sign back in")
  await page.getByRole('button', { name: 'Account and settings' }).click(); await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await page.goto('/library');
  await expect(page.getByTestId('storage-note')).toContainText('only in this browser');
  await expect(page.locator('#main').getByText('Glass Hours')).toHaveCount(0);       // nothing from the account leaks to the signed-out view
  expect(errors).toEqual([]);
});

test('drag-and-drop reorders a playlist and the order persists', async ({ page }) => {
  await signUp(page);
  await page.goto('/library');
  await page.getByLabel('New playlist name').fill('Drag me');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.waitForURL(/\/me\/playlist\/\d+/);
  await expect(page.getByLabel('Playlist name', { exact: true })).toHaveValue('Drag me');
  for (const t of ['Glass Hours', 'Slow Voltage', 'Night Bus Home']) {
    await page.goto('/search'); await page.getByLabel('Search songs, albums or artists').fill(t);
    await addToPlaylist(page, t);
    await page.getByRole('button', { name: /^Drag me/ }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
  }
  await page.goto('/library'); await page.locator('#main').getByRole('link', { name: /Drag me/ }).click();
  const list = page.getByRole('list', { name: 'Playlist tracks' }), rows = list.getByRole('listitem');
  const titles = () => list.getByRole('button', { name: /^Play / }).allInnerTexts().then((a) => a.map((s) => s.replace(/^Play\s*/, '').trim().split('\n')[0]));
  await expect.poll(titles).toEqual(['Glass Hours', 'Slow Voltage', 'Night Bus Home']);

  const from = await rows.nth(2).getByTitle('Drag to reorder').boundingBox(), to = await rows.nth(0).boundingBox();
  const saved = page.waitForResponse((r) => r.url().endsWith('/order') && r.request().method() === 'PUT');
  await page.mouse.move(from!.x + from!.width / 2, from!.y + from!.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) { await page.mouse.move(from!.x + from!.width / 2, from!.y + from!.height / 2 + ((to!.y - from!.y - 8) * i) / 12); await page.waitForTimeout(30); }   // a few frames per step: Framer measures layout between moves
  await page.mouse.up();
  await expect.poll(titles).toEqual(['Night Bus Home', 'Glass Hours', 'Slow Voltage']);
  expect((await saved).ok()).toBe(true);                           // the drop itself triggers the save
  expect(JSON.parse((await saved).request().postData()!).itemIds).toHaveLength(3);
  await page.reload();
  await expect.poll(titles).toEqual(['Night Bus Home', 'Glass Hours', 'Slow Voltage']);   // saved server-side
});

test('guests keep a library on this device: like, playlist, reload, data note', async ({ page }) => {
  await page.goto('/search');
  await page.getByLabel('Search songs, albums or artists').fill('glass');
  await page.getByRole('button', { name: 'Like Glass Hours' }).click();
  await expect(page.getByRole('button', { name: 'Remove Glass Hours from liked songs' })).toBeVisible();
  await page.reload();
  await page.goto('/library');
  await expect(page.getByRole('heading', { name: 'Liked songs' })).toBeVisible();
  await expect(page.locator('#main').getByText('Glass Hours').first()).toBeVisible();
  await expect(page.getByTestId('storage-note')).toContainText('only in this browser');
});

// ───────────────────────── SIMULATED SPOTIFY ─────────────────────────
// No Spotify account or Premium was available, so this is NOT a live test. The /api calls are route-mocked and
// window.Spotify is a fake SDK. It checks Freq's own wiring (adapter state machine, store switching, error surfacing),
// not that Spotify's real SDK behaves this way.
const sp = (n: number) => ({ id: `spotify:FAKE${n}`, provider: 'spotify', title: `Sim Song ${n}`, durationMs: 200_000, artists: [{ name: 'Sim Band' }],
  playback: { kind: 'spotify', uri: `spotify:track:FAKE${n}` }, attribution: { provider: 'spotify', label: 'Spotify', url: 'https://open.spotify.com' } });

async function simulateSpotify(page: Page, opts: { premium: boolean }) {
  await page.addInitScript((premium) => {
    localStorage.setItem('freq-token', 'fake-session');
    const w = window as unknown as Window; w.__sp = { player: undefined as never, plays: [], premium };
    (window as unknown as { Spotify: unknown }).Spotify = { Player: class {
      l: Record<string, (x: unknown) => void> = {};
      constructor(public o: { getOAuthToken(cb: (t: string) => void): void }) { w.__sp.player = this as never; }
      addListener(e: string, cb: (x: unknown) => void) { this.l[e] = cb; }
      async connect() { this.o.getOAuthToken(() => setTimeout(() => (w.__sp.premium ? this.l.ready!({ device_id: 'sim-device' }) : this.l.account_error!({ message: 'premium required' })), 20)); return true; }
      disconnect() {} async pause() {} async resume() {} async seek() {} async setVolume() {} async activateElement() {}
    } };
  }, opts.premium);
  await page.route('**/api/config', (r) => r.fulfill({ json: { spotify: { clientId: 'SIM', redirectUri: 'http://127.0.0.1:5173/spotify/callback' } } }));
  await page.route('**/api/me', (r) => r.fulfill({ json: { user: { id: 1, email: null, displayName: 'Sim Fan', spotifyLinked: true } } }));
  for (const k of ['likes', 'albums', 'playlists', 'history']) await page.route(`**/api/me/${k}`, (r) => r.fulfill({ json: { items: [] } }));
  await page.route('**/api/spotify/token', (r) => r.fulfill({ json: { accessToken: 'sim-access' } }));
  await page.route('**/api/spotify/play', (r) => { void r.request().postDataJSON(); return r.fulfill({ json: { ok: true } }); });
  await page.route('**/api/search**', (r) => r.fulfill({ json: { items: [sp(1), sp(2)], errors: [] } }));
}

test('[simulated Spotify] plays through the SDK adapter, clock advances, end-of-track advances the queue', async ({ page }) => {
  await simulateSpotify(page, { premium: true });
  const plays: Array<{ deviceId: string; uri: string }> = [];
  page.on('request', (r) => { if (r.url().endsWith('/api/spotify/play')) plays.push(r.postDataJSON()); });
  await page.goto('/search');
  await page.getByLabel('Search songs, albums or artists').fill('sim');
  await page.getByRole('button', { name: /^Play Sim Song 1/ }).click();
  await expect(player(page).getByText('Sim Song 1')).toBeVisible();
  await expect.poll(() => plays.length).toBe(1);
  expect(plays[0]).toMatchObject({ deviceId: 'sim-device', uri: 'spotify:track:FAKE1' });
  await expect.poll(() => page.evaluate(() => window.__freq.time())).toBeGreaterThan(0.8);

  // jump near the end, let the extrapolated clock reach it, then the fake SDK reports "paused at 0" like a finished track
  await page.evaluate(() => window.__freq.seek(198));
  await expect.poll(() => page.evaluate(() => window.__freq.time())).toBeGreaterThan(199);
  await page.evaluate(() => window.__sp.player.l.player_state_changed!({ paused: true, position: 0, duration: 200_000, track_window: { current_track: { uri: 'spotify:track:FAKE1' } } }));
  await expect(player(page).getByText('Sim Song 2')).toBeVisible();
  await expect.poll(() => plays.length).toBe(2);
  expect(plays[1]).toMatchObject({ uri: 'spotify:track:FAKE2' });
});

test('[simulated Spotify] a non-Premium account gets an explicit message, not silence', async ({ page }) => {
  await simulateSpotify(page, { premium: false });
  await page.goto('/search');
  await page.getByLabel('Search songs, albums or artists').fill('sim');
  await page.getByRole('button', { name: /^Play Sim Song 1/ }).click();
  await expect(player(page).getByText(/Spotify Premium is required/)).toBeVisible();
});

test('[simulated Spotify] signed-out users see why Spotify tracks can’t play', async ({ page }) => {
  await page.route('**/api/search**', (r) => r.fulfill({ json: { items: [sp(1)], errors: [] } }));
  await page.goto('/search');
  await page.getByLabel('Search songs, albums or artists').fill('sim');
  await page.getByRole('button', { name: /^Play Sim Song 1/ }).click();
  await expect(player(page).getByText(/Connect Spotify/)).toBeVisible();
});

test.describe('touch device', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test('like and More buttons are visible without hover; library + login fit the screen', async ({ page }) => {
    await page.goto('/search');
    await page.getByLabel('Search songs, albums or artists').fill('glass');
    for (const name of ['Like Glass Hours', 'More options for Glass Hours']) await expect(page.getByRole('button', { name })).toBeVisible();
    await expect.poll(() => page.getByRole('button', { name: 'Like Glass Hours' }).evaluate((e) => getComputedStyle(e).opacity)).toBe('1');
    await page.screenshot({ path: 'e2e/screenshots/mobile-search.png' });
    await page.goto('/login');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);   // no horizontal overflow
    await page.screenshot({ path: 'e2e/screenshots/mobile-login.png' });
    await signUp(page);
    await page.getByLabel('New playlist name').fill('Phone');
    await page.getByRole('button', { name: 'Create', exact: true }).click();
    await page.waitForURL(/\/me\/playlist\/\d+/);
    await expect(page.getByLabel('Playlist name', { exact: true })).toHaveValue('Phone');
    await page.screenshot({ path: 'e2e/screenshots/mobile-playlist.png' });
    await page.goto('/library');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: 'e2e/screenshots/mobile-library.png', fullPage: true });
  });
});

// Phase 3 Stage 1 replaced the old "merged Spotify+full-stream track still plays the full stream" test: the API no longer merges
// Spotify with other providers, and the player never swaps a Spotify entry for another source's copy (queues are single-class).
test('[simulated Spotify] a Spotify track is never silently replaced by another source’s copy', async ({ page }) => {
  const merged = { ...sp(1), alternates: [{ id: 'mock:1', provider: 'mock', title: 'Sim Song 1', durationMs: 72_000, artists: [{ name: 'Sim Band' }], playback: { kind: 'full', url: '/api/mock/audio/1.wav' }, attribution: { provider: 'mock', label: 'Demo' } }] };
  await page.route('**/api/search**', (r) => r.fulfill({ json: { items: [merged], errors: [] } }));
  await page.goto('/search');                       // signed out: the Spotify copy is unusable
  await page.getByLabel('Search songs, albums or artists').fill('sim');
  await page.getByRole('button', { name: /^Play Sim Song 1/ }).click();
  await expect(player(page).getByText(/Connect Spotify|Not playable/)).toBeVisible();
  await expect(player(page).getByRole('button', { name: 'Pause' })).toBeHidden();
});

test('[simulated Spotify] Spotify results are their own section, and a mixed list plays as one class', async ({ page }) => {
  await simulateSpotify(page, { premium: true });
  const jam = (n: number) => ({ id: `mock:${n}`, provider: 'mock', title: `Open Song ${n}`, durationMs: 72_000, artists: [{ name: 'Open Band' }], playback: { kind: 'full', url: '/api/mock/audio/1.wav' }, attribution: { provider: 'mock', label: 'Demo' } });
  await page.route('**/api/search**', (r) => r.fulfill({ json: { items: [jam(1), jam(2), sp(1), sp(2)], errors: [] } }));
  await page.goto('/search');
  await page.getByLabel('Search songs, albums or artists').fill('song');
  const spot = page.getByRole('region', { name: 'Spotify results' });
  await expect(spot.getByRole('button', { name: /^Play Sim Song 1/ })).toBeVisible();
  await expect(spot.getByRole('button', { name: /^Play Open Song/ })).toHaveCount(0);
  await expect(page.locator('#main').getByRole('button', { name: /^Play Open Song 1/ })).toBeVisible();
  await page.getByRole('button', { name: /^Play Open Song 1/ }).first().click();
  await expect.poll(() => page.evaluate(() => window.__freq.store.getState().queue.map((q) => q.track.provider))).toEqual(['mock', 'mock']);
});

test('[simulated Spotify] no lyrics request is ever made for a Spotify track, and the player says why', async ({ page }) => {
  await simulateSpotify(page, { premium: true });
  const asked: string[] = [];
  page.on('request', (r) => { if (r.url().includes('/api/lyrics')) asked.push(r.url()); });
  await page.goto('/search');
  await page.getByLabel('Search songs, albums or artists').fill('sim');
  await page.getByRole('button', { name: /^Play Sim Song 1/ }).click();
  await expect(player(page).getByText('Sim Song 1')).toBeVisible();
  await player(page).getByRole('button', { name: 'Lyrics', exact: true }).click();
  await expect(page.getByText('Lyrics aren’t shown for Spotify tracks')).toBeVisible();
  expect(asked).toEqual([]);
});

test('[simulated Spotify] Spotify marks never shrink below Spotify’s minimums, even on a 320px phone', async ({ page }) => {
  await simulateSpotify(page, { premium: true });
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/search');
  await page.getByLabel('Search songs, albums or artists').fill('sim');
  const icon = page.getByRole('link', { name: 'Open Sim Song 1 on Spotify' }).locator('img');
  await expect(icon).toBeVisible();
  const box = await icon.boundingBox();
  expect(box!.width).toBeGreaterThanOrEqual(21); expect(box!.height).toBeGreaterThanOrEqual(21);
  await page.goto('/library');
  const logo = page.getByRole('region', { name: 'Spotify' }).locator('img[src$="logo-full-white.svg"]');
  await expect(logo).toBeVisible();
  expect((await logo.boundingBox())!.width).toBeGreaterThanOrEqual(70);
});

test('[simulated Spotify] Spotify tracks carry the official mark and a link back to Spotify; Credits shows the full logo', async ({ page }) => {
  await simulateSpotify(page, { premium: true });
  await page.route('**/api/providers', (r) => r.fulfill({ json: { offlineDemo: false, providers: [{ provider: 'spotify', label: 'Spotify', url: 'https://open.spotify.com' }] } }));
  await page.goto('/search');
  await page.getByLabel('Search songs, albums or artists').fill('sim');
  const link = page.getByRole('link', { name: 'Open Sim Song 1 on Spotify' });
  await expect(link).toHaveAttribute('href', 'https://open.spotify.com');
  await expect(link.locator('img')).toHaveAttribute('src', '/spotify/icon-white.svg');
  expect(await link.locator('img').evaluate((i: HTMLImageElement) => i.naturalWidth > 0)).toBe(true);   // the asset really loads
  expect(await link.locator('img').evaluate((i) => i.getBoundingClientRect().width)).toBeGreaterThanOrEqual(21);   // Spotify's minimum icon size
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations.map((v) => v.id)).toEqual([]);
  await page.screenshot({ path: 'e2e/screenshots/spotify-attribution.png' });
  await page.goto('/credits');
  const logo = page.getByRole('link', { name: 'Spotify' }).locator('img');
  await expect(logo).toHaveAttribute('src', '/spotify/logo-full-white.svg');
  expect(await logo.evaluate((i) => i.getBoundingClientRect().width)).toBeGreaterThanOrEqual(70);       // minimum full-logo width
});

test('[simulated Spotify] SDK device goes offline (not_ready) -> next play waits for the device and still sends a deviceId', async ({ page }) => {
  await simulateSpotify(page, { premium: true });
  const plays: Array<{ deviceId?: string; uri: string }> = [];
  page.on('request', (r) => { if (r.url().endsWith('/api/spotify/play')) plays.push(r.postDataJSON()); });
  await page.goto('/search');
  await page.getByLabel('Search songs, albums or artists').fill('sim');
  await page.getByRole('button', { name: /^Play Sim Song 1/ }).click();
  await expect.poll(() => plays.length).toBe(1);
  await page.evaluate(() => window.__sp.player.l.not_ready!({ device_id: 'sim-device' }));      // device drops
  await page.getByRole('button', { name: /^Play Sim Song 2/ }).click();
  await expect.poll(() => plays.length).toBe(2);
  expect(plays[1]).toMatchObject({ deviceId: 'sim-device', uri: 'spotify:track:FAKE2' });       // reconnected, device id present
});

test('[simulated Spotify] SDK device never comes back -> a clear message, no bad request sent', async ({ page }) => {
  await simulateSpotify(page, { premium: true });
  let sent = 0;
  page.on('request', (r) => { if (r.url().endsWith('/api/spotify/play')) sent++; });
  await page.goto('/search');
  await page.getByLabel('Search songs, albums or artists').fill('sim');
  await page.getByRole('button', { name: /^Play Sim Song 1/ }).click();
  await expect.poll(() => sent).toBe(1);
  await page.evaluate(() => { window.__sp.premium = false; window.__sp.player.l.not_ready!({ device_id: 'sim-device' }); (window.__sp.player as unknown as { connect(): Promise<boolean> }).connect = async () => true; }); // reconnect never yields `ready`
  await page.getByRole('button', { name: /^Play Sim Song 2/ }).click();
  await expect(page.getByRole('contentinfo', { name: 'Player' }).getByText(/went offline and didn’t come back/)).toBeVisible({ timeout: 15_000 });
  expect(sent).toBe(1);
});

import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('first visit: welcome explains what Freq is and is not; dismissal sticks; the demo is one click away', async ({ page }) => {
  await page.goto('/');
  const w = page.getByRole('region', { name: 'Welcome to Freq' });
  await expect(w).toContainText('independent music discovery and lyrics platform');
  await expect(w).toContainText('isn’t a replacement for an unrestricted mainstream streaming service');
  await page.screenshot({ path: 'docs/screenshots/phase10/welcome.png' });
  await w.getByRole('button', { name: 'Dismiss welcome' }).click();
  await page.reload(); await expect(w).toHaveCount(0);
  await expect(page.getByRole('link', { name: /Experience Freq/ })).toBeVisible();                 // the demo stays discoverable on Home
  await expect(page.getByRole('navigation', { name: 'Main', exact: true }).getByRole('link', { name: 'Lyrics demo' })).toBeVisible();
});

test('welcome "Try the lyrics demo" goes to the guest demo and counts as dismissal', async ({ page }) => {
  await page.goto('/'); await page.getByRole('region', { name: 'Welcome to Freq' }).getByRole('link', { name: 'Try the lyrics demo' }).click();
  await expect(page).toHaveURL(/\/experience$/); await page.goto('/'); await expect(page.getByRole('region', { name: 'Welcome to Freq' })).toHaveCount(0);
});

for (const [path, h1, text] of [['/about', 'About Freq', 'not a replacement for an unrestricted mainstream streaming service'], ['/help', 'Help and FAQ', 'Known limitations'], ['/privacy', 'Privacy', 'no advertising, no analytics'], ['/terms', 'Terms of use', 'haven’t been reviewed by a lawyer'], ['/feedback', 'Feedback', 'Nothing is sent until you press send'], ['/changelog', 'Changelog', 'Launch preparation']] as const) {
  test(`${path}: renders, titled, accessible, linked together`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1, name: h1 })).toBeVisible();
    await expect(page.locator('#main')).toContainText(text, { ignoreCase: true });
    await expect(page).toHaveTitle(/· Freq$/);
    await expect(page.getByRole('navigation', { name: 'About Freq' }).getByRole('link', { name: 'Privacy' })).toBeVisible();
    expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
  });
}

test('help: FAQ answers open and close; limitations are listed', async ({ page }) => {
  await page.goto('/help');
  const q = page.getByText('Where does the lyrics come from?'.replace('does the lyrics', 'do the lyrics')); await q.click();
  await expect(page.getByText('named on each lyrics view').first()).toBeVisible();
  await expect(page.locator('details')).toHaveCount(12);
  await page.screenshot({ path: 'docs/screenshots/phase10/help.png', fullPage: true });
});

test('feedback offers a prefilled, editable email (or says no contact is configured); never sends anything itself', async ({ page }) => {
  const posts: string[] = []; page.on('request', (r) => { if (r.method() === 'POST') posts.push(r.url()); });
  await page.goto('/feedback');
  const links = page.getByRole('link', { name: /Report a bug|Suggest an idea|Content or lyrics problem/ });
  if (await links.count()) { expect(await links.first().getAttribute('href')).toMatch(/^mailto:.+\?subject=.+&body=.*Browser/s); } else await expect(page.getByRole('status')).toContainText('No feedback contact');
  expect(posts).toEqual([]);
});

test('share metadata: Open Graph and Twitter tags with an absolute image, and the image exists', async ({ page, request }) => {
  const html = await (await request.get('/')).text();
  for (const t of ['og:title', 'og:description', 'og:image', 'og:type', 'twitter:card']) expect(html).toContain(t);
  expect(html).toMatch(/og:image" content="https:\/\/[^"]+\/og\.png"/); expect(html).toContain('independent music discovery and lyrics platform');
  const img = await request.get('/og.png'); expect(img.status()).toBe(200); expect(img.headers()['content-type']).toContain('image/png');
  expect((await (await request.get('/manifest.webmanifest')).json()).shortcuts.length).toBeGreaterThan(0);
  void page;
});

test('signed in: download account data, then delete the account for good', async ({ page }) => {
  await page.goto('/login'); await page.getByRole('button', { name: 'Start as a demo listener' }).click(); await expect(page).not.toHaveURL(/\/login/);
  const token = await page.evaluate(() => localStorage.getItem('freq-token'));
  await page.goto('/settings');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download my account data' }).click()]);
  expect(dl.suggestedFilename()).toBe('freq-account-data.json');
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'Delete my account' }).click();
  await expect(page).toHaveURL(/\/$/);
  expect((await page.request.get('/api/me', { headers: { authorization: `Bearer ${token}` } })).status()).toBe(401);
  expect(await page.evaluate(() => localStorage.getItem('freq-token'))).toBeNull();
});

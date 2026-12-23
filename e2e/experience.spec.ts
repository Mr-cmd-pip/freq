import { expect, test } from '@playwright/test';

type Freq = { seek(s: number): void; time(): number; store: { getState(): { togglePlay(): void; status: string } } };
declare global { interface Window { __freq: Freq } }

const line = (page: import('@playwright/test').Page, text: string) => page.locator('.ly-line', { hasText: text });
async function at(page: import('@playwright/test').Page, t: number, settle = 1400) {
  await page.evaluate((s) => { const st = window.__freq.store.getState(); if (st.status === 'playing') st.togglePlay(); window.__freq.seek(s); }, t);
  await page.waitForTimeout(settle);
}

test.describe('/experience (guest demo)', () => {
  test('a guest can reach it from Home, it labels itself synthetic, and needs no network beyond two static files', async ({ page }) => {
    const apis: string[] = [];
    page.on('request', (r) => { if (/\/api\/(lyrics|spotify|me)/.test(r.url())) apis.push(r.url()); });
    await page.goto('/');
    await page.getByRole('link', { name: 'Try the lyrics demo' }).click();
    await expect(page).toHaveURL(/\/experience$/);
    await expect(page.getByTestId('synthetic-notice')).toContainText('not a real recording');
    await page.getByRole('button', { name: 'Play demo' }).click();
    await expect(page.getByText('Word-synced')).toBeVisible();
    await expect(page.getByText('Source: Freq demo fixture')).toBeVisible();
    expect(apis).toEqual([]);                                       // no lyrics API, no account endpoints
  });

  test('audio starts after the click, lines and words follow the clock, seeking and pause/resume work', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/experience');
    await page.getByRole('button', { name: 'Play demo' }).click();
    await expect.poll(() => page.evaluate(() => window.__freq.time())).toBeGreaterThan(0.8);   // the real audio element is playing
    await at(page, 7.5);
    await expect(line(page, 'Streetlights')).toHaveAttribute('data-s', 'active');
    await at(page, 40.5);                                                                       // forward seek, into the chorus
    await expect(line(page, 'Let it spill')).toHaveAttribute('data-s', 'active');
    await at(page, 14.5);                                                                       // backward seek, into the duet
    await expect(line(page, 'I count them')).toHaveAttribute('data-s', 'active');
    await page.getByRole('button', { name: 'Resume demo' }).click();
    await expect(page.getByRole('button', { name: 'Pause demo' })).toBeVisible();
    await page.getByRole('button', { name: 'Pause demo' }).click();
    const t1 = await page.evaluate(() => window.__freq.time()); await page.waitForTimeout(600);
    expect(await page.evaluate(() => window.__freq.time())).toBeCloseTo(t1, 1);                 // paused means the clock stops
    await page.getByRole('button', { name: /Instrumental gap/ }).click();
    await page.waitForTimeout(1200);
    expect(await page.evaluate(() => window.__freq.time())).toBeGreaterThan(24);                // the jump buttons seek
    await page.screenshot({ path: 'e2e/screenshots/experience-desktop.png' });
  });
});

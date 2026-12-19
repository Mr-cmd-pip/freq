import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { file, wav } from './fixtures';

const headersFile = readFileSync(new URL('../apps/web/public/_headers', import.meta.url), 'utf8');
const header = (name: string) => new RegExp(`^\\s+${name}:\\s*(.+)$`, 'm').exec(headersFile)?.[1]?.trim() ?? '';

/** Serve every document with the production security headers (Pages applies _headers in production; the local preview server doesn't) and record violations. */
async function withProductionHeaders(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __csp: string[] }; w.__csp = [];
    document.addEventListener('securitypolicyviolation', (e) => w.__csp.push(`${e.effectiveDirective} blocked ${e.blockedURI}`));
  });
  await page.route('**/*', async (route) => {
    if (route.request().resourceType() !== 'document') return route.fallback();
    const res = await route.fetch();
    await route.fulfill({ response: res, headers: { ...res.headers(), 'content-security-policy': header('Content-Security-Policy'), 'content-security-policy-report-only': '', 'x-extra': '1' } });
  });
}
const violations = (page: Page) => page.evaluate(() => (window as unknown as { __csp: string[] }).__csp);

test('headers file: framing, plugins, base-uri, HSTS and permissions are set; the full CSP is report-only until Spotify is verified', () => {
  expect(header('Content-Security-Policy')).toMatch(/frame-ancestors 'none'.*object-src 'none'.*base-uri 'self'/);
  expect(header('X-Frame-Options')).toBe('DENY'); expect(header('Strict-Transport-Security')).toMatch(/max-age=\d{7,}/); expect(header('Permissions-Policy')).toContain('camera=()');
  expect(header('Content-Security-Policy-Report-Only')).toMatch(/script-src 'self' 'sha256-.+' https:\/\/sdk\.scdn\.co/);
});

test('the app runs clean under the FULL policy: no violations across pages, playback, lyrics, local files, insights and replay', async ({ page }) => {
  // The full policy is enforced for this test even though production only reports it.
  const full = header('Content-Security-Policy-Report-Only').replace(/; report-uri [^;]+/, '');
  await page.addInitScript(() => { const w = window as unknown as { __csp: string[] }; w.__csp = []; document.addEventListener('securitypolicyviolation', (e) => w.__csp.push(`${e.effectiveDirective} blocked ${e.blockedURI}`)); });
  await page.route('**/*', async (route) => {
    if (route.request().resourceType() !== 'document') return route.fallback();
    const res = await route.fetch(); await route.fulfill({ response: res, headers: { ...res.headers(), 'content-security-policy': full } });
  });
  const seen: string[] = [];
  for (const p of ['/', '/search?q=glass', '/credits', '/settings', '/insights', '/replay', '/studio', '/experience']) { await page.goto(p); await page.waitForLoadState('networkidle'); seen.push(...(await violations(page))); }
  await page.goto('/search?q=glass'); await page.getByRole('button', { name: /^Play Glass Hours/ }).first().click();
  await expect(page.getByRole('contentinfo', { name: 'Player' }).getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Lyrics', exact: true }).click(); await page.waitForTimeout(800);
  await page.goto('/local'); await page.getByLabel('Choose audio and lyrics files').setInputFiles([file('A - B.wav', 'audio/wav', wav(4))]); await page.waitForTimeout(500);
  seen.push(...(await violations(page)));
  expect(seen).toEqual([]);
});

test('production headers (enforced part) do not break the app', async ({ page }) => {
  await withProductionHeaders(page); await page.goto('/'); await expect(page.getByRole('navigation', { name: 'Main', exact: true })).toBeVisible();
  expect(await violations(page)).toEqual([]);
});

test('crash reports: sent once, anonymous, no query string; switchable off; never for network noise', async ({ page }) => {
  const sent: Array<{ url: string; body: Record<string, string>; cookie?: string }> = [];
  page.on('request', (r) => { if (r.url().endsWith('/api/client-error')) sent.push({ url: r.url(), body: JSON.parse(r.postData() ?? '{}'), cookie: r.headers().cookie }); });
  await page.goto('/credits?secret=abc');
  await page.evaluate(() => { setTimeout(() => { throw new Error('boom code=SECRET1'); }); });
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]!.body.route).toBe('/credits'); expect(sent[0]!.body.kind).toBe('error'); expect(sent[0]!.cookie).toBeUndefined(); expect(JSON.stringify(sent[0])).not.toContain('secret=abc');
  await page.evaluate(() => { setTimeout(() => { throw new Error('Failed to fetch'); }); }); await page.waitForTimeout(400); expect(sent).toHaveLength(1);
  await page.goto('/settings'); await page.getByLabel('Send anonymous crash reports').uncheck(); await page.reload();
  await page.evaluate(() => { setTimeout(() => { throw new Error('another one'); }); }); await page.waitForTimeout(600);
  expect(sent).toHaveLength(1);
});

test('erase everything on this device: library, history, lyric memory and settings are gone', async ({ page }) => {
  await page.goto('/search'); await page.getByLabel('Search songs, albums or artists').fill('glass'); await page.getByRole('button', { name: 'Like Glass Hours' }).click();
  await page.evaluate(() => { localStorage.setItem('freq.local.lyrics', '{"a":1}'); localStorage.setItem('freq.theme', 'light'); });
  await page.goto('/settings');
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'Erase everything on this device' }).click();
  await expect(page).toHaveURL(/\/$/);
  expect(await page.evaluate(() => ['freq.guest.v1', 'freq.local.lyrics', 'freq.theme', 'freq-player'].filter((k) => localStorage.getItem(k) !== null))).toEqual([]);   // (the app may write fresh caches again as it reloads)
});

test('API: deep health, security headers on responses, no CORS, oversize refused', async ({ request, baseURL }) => {
  const h = await request.get('/api/health?deep=1'); expect(h.status()).toBe(200); expect(await h.json()).toMatchObject({ ok: true, db: 'ok' });
  const r = await request.get('/api/config', { headers: { origin: 'https://evil.example' } });
  expect(r.headers()['x-content-type-options']).toBe('nosniff'); expect(r.headers()['cache-control']).toBe('no-store'); expect(r.headers()['access-control-allow-origin']).toBeUndefined();
  const big = await request.post('/api/auth/demo', { data: { name: 'x'.repeat(70_000) } }); expect(big.status()).toBe(413);
  void baseURL;
});

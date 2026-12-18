import { expect, test, type Page } from '@playwright/test';
import { writeFileSync } from 'node:fs';

type Freq = { seek(s: number): void; time(): number; lineRenders?: number; frameCost?: number[]; store: { getState(): { togglePlay(): void; status: string } } };
declare global { interface Window { __freq: Freq } }

async function openLyrics(page: Page, album = 'mock:album:1', track = 0) {
  await page.goto(`/album/${album}`);
  await page.getByRole('button', { name: new RegExp(`^Play .*`) }).nth(track).click();
  await page.getByRole('button', { name: 'Lyrics', exact: true }).click();
}
/** Pause, jump to `t`, let the spring/transitions settle. */
async function at(page: Page, t: number, settle = 1400) {
  await page.evaluate((s) => { const st = window.__freq.store.getState(); if (st.status === 'playing') st.togglePlay(); window.__freq.seek(s); }, t);
  await page.waitForTimeout(settle);
}
const line = (page: Page, text: string) => page.locator('.ly-line', { hasText: text });
const scroller = (page: Page) => page.locator('.ly-scroll');

test.describe('lyrics view (word-synced TTML demo track)', () => {
  test('screenshots: first line, mid-song, duet section', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openLyrics(page);
    await expect(page.getByText('Word-synced')).toBeVisible();
    await expect(page.getByText('Source: Freq demo lyrics')).toBeVisible();

    await at(page, 7.5);                                              // 1) first line, mid-word
    await expect(line(page, 'Streetlights')).toHaveAttribute('data-s', 'active');
    await page.screenshot({ path: 'e2e/screenshots/lyrics-1-first-line.png' });

    await at(page, 24.8);                                             // 2) mid-song
    await expect(line(page, 'Nothing here is gone')).toHaveAttribute('data-s', 'active');
    await page.screenshot({ path: 'e2e/screenshots/lyrics-2-mid-song.png' });

    await at(page, 41.2);                                             // 3) duet: v1 above, v2 (right-aligned) active
    const v2 = line(page, 'Let it spill');
    await expect(v2).toHaveAttribute('data-s', 'active');
    await expect(v2).toHaveAttribute('data-agent', 'v2');
    await expect(line(page, 'Hold the light, hold the light').first()).toHaveAttribute('data-agent', 'v1');
    await page.screenshot({ path: 'e2e/screenshots/lyrics-3-duet.png' });

    await at(page, 31);                                               // bonus: instrumental break shows the dots
    await expect(page.locator('.ly-gap[data-s="active"]')).toHaveCount(1);
    await page.screenshot({ path: 'e2e/screenshots/lyrics-4-instrumental-dots.png' });
  });

  test('styling rules: blur grows with distance, bg vocals smaller, duet alignment, 1/3 scroll anchor', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openLyrics(page);
    await at(page, 41.2);
    const blur = (text: string) => page.evaluate((t) => parseFloat(getComputedStyle([...document.querySelectorAll('.ly-line')].find((e) => e.textContent?.includes(t))!).filter.replace(/[^\d.]/g, '') || '0'), text);
    const [near, far] = [await blur('Glass hours, glass hours'), await blur('Till the morning')]; // upcoming, ~1 and ~4 items ahead
    expect(near).toBeGreaterThan(0); expect(far).toBeGreaterThan(near);   // upcoming lines: blur grows with distance
    const fs = (sel: string) => page.locator(sel).first().evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
    expect(await fs('.ly-line[data-bg="true"]')).toBeLessThan(await fs('.ly-line[data-bg="false"]'));
    const box = async (t: string) => (await line(page, t).first().boundingBox())!;
    const root = (await scroller(page).boundingBox())!;
    const a = await box('Let it spill');
    expect(a.x + a.width).toBeGreaterThan(root.x + root.width - 60);        // v2 hugs the right edge
    expect((await box('Hold the light, hold the light')).x).toBeLessThan(root.x + 40); // v1 hugs the left edge
    expect(Math.abs(a.y - root.y - root.height / 3)).toBeLessThan(60);       // active line ≈ 1/3 from the top
  });

  test('click a line seeks; manual scroll pauses auto-scroll, button and 3s idle resume it', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openLyrics(page);
    await at(page, 10);
    await line(page, 'We were never late').click();
    await expect.poll(() => page.evaluate(() => window.__freq.time())).toBeGreaterThan(46.4);
    await expect.poll(() => page.evaluate(() => window.__freq.time())).toBeLessThan(48);

    await page.evaluate(() => { const st = window.__freq.store.getState(); if (st.status === 'playing') st.togglePlay(); });
    await scroller(page).hover();
    await page.mouse.wheel(0, -700);
    const jump = page.getByRole('button', { name: 'Jump to current' });
    await expect(jump).toBeVisible();
    const y0 = await scroller(page).evaluate((e) => e.scrollTop);
    await page.evaluate(() => window.__freq.seek(52));                       // line changes while the user is scrolling...
    await page.waitForTimeout(700);
    expect(Math.abs((await scroller(page).evaluate((e) => e.scrollTop)) - y0)).toBeLessThan(5); // ...but we don't fight them
    await jump.click();
    await expect(jump).toBeHidden();
    await page.waitForTimeout(1300);
    expect(Math.abs((await line(page, 'Till the morning').boundingBox())!.y - (await scroller(page).boundingBox())!.y - 800 / 3 * 0.9)).toBeLessThan(90);

    await scroller(page).hover(); await page.mouse.wheel(0, 500);          // idle auto-resume
    await expect(jump).toBeVisible();
    await expect(jump).toBeHidden({ timeout: 5000 });
  });

  test('offset control is ±0.1s, clamped display, saved per track', async ({ page }) => {
    await openLyrics(page);
    for (let i = 0; i < 3; i++) await page.getByRole('button', { name: '+0.1s: show lyrics earlier' }).click();
    await expect(page.getByRole('group', { name: 'Lyrics timing offset' }).locator('output')).toHaveText('+0.3s');
    // the offset really moves the lyric clock: at t=5.8s the first line (starts 6.0) is current with +0.3
    await at(page, 5.8, 600);
    await expect(line(page, 'Streetlights')).toHaveAttribute('data-s', 'active');
    await page.reload();
    await page.getByRole('button', { name: /^Play Glass Hours/ }).click();
    await page.getByRole('button', { name: 'Lyrics', exact: true }).click();
    await expect(page.getByRole('group', { name: 'Lyrics timing offset' }).locator('output')).toHaveText('+0.3s');
    await page.getByRole('button', { name: 'Next', exact: true }).click();    // different track -> its own offset
    await expect(page.getByRole('group', { name: 'Lyrics timing offset' }).locator('output')).toHaveText('0.0s');
  });

  test('reduced motion: no breathing/lift, scroll snaps without a spring', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 1280, height: 800 });
    await openLyrics(page);
    await at(page, 31, 300);
    expect(await page.locator('.ly-gap span').first().evaluate((e) => getComputedStyle(e).animationName)).toBe('none');
    // Sample the scroll position every frame across the seek. A spring would pass through many positions; a snap goes old -> new (load-independent, unlike a fixed wait).
    const sampled = page.evaluate(() => new Promise<number[]>((done) => { const out: number[] = [], el = document.querySelector('.ly-scroll')!, t0 = performance.now(); const f = () => { out.push(Math.round(el.scrollTop)); if (performance.now() - t0 < 1500) requestAnimationFrame(f); else done(out); }; f(); }));
    await at(page, 41.2, 0);
    const path = [...new Set(await sampled)];
    expect(path.length, `scroll positions visited: ${path.join(', ')}`).toBeLessThanOrEqual(3);   // start, (optional layout step), end
    const a = (await line(page, 'Let it spill').boundingBox())!, r = (await scroller(page).boundingBox())!;
    expect(Math.abs(a.y - r.y - r.height / 3)).toBeLessThan(60);
  });
});

test.describe('other lyric formats and states', () => {
  test('line-synced LRC: says so, and that word timing is estimated', async ({ page }) => {
    await openLyrics(page, 'mock:album:1', 2);                                 // Night Bus Home (LRC)
    await expect(page.getByText('Line-synced')).toBeVisible();
    await expect(page.getByText(/word timing is estimated/)).toBeVisible();
  });
  test('Enhanced LRC track is word-synced (no estimate flag)', async ({ page }) => {
    await openLyrics(page, 'mock:album:1', 1);
    await expect(page.getByText('Word-synced')).toBeVisible();
    await expect(page.getByText(/word timing is estimated/)).toHaveCount(0);
  });
  test('unsynced text: "Not synced" badge, static scrollable text, no offset control, no seek', async ({ page }) => {
    await openLyrics(page, 'mock:album:2', 0);                                 // Tidal Clock (plain)
    await expect(page.getByText('Not synced')).toBeVisible();
    await expect(page.getByText('Word-synced')).toHaveCount(0);
    await expect(page.getByText('Counting out what we forgot')).toBeVisible();
    await expect(page.getByRole('group', { name: 'Lyrics timing offset' })).toHaveCount(0);
  });
  test('track without lyrics -> explicit empty state; report link present when lyrics exist', async ({ page }) => {
    await openLyrics(page, 'mock:album:2', 1);                                 // Porch Light (none)
    await expect(page.getByRole('status').filter({ hasText: 'No lyrics found' })).toBeVisible();
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await page.getByRole('button', { name: 'Previous', exact: true }).click();
    await openLyrics(page);
    await expect(page.getByRole('link', { name: /Report lyrics/ })).toHaveAttribute('href', /report\?track=mock%3A1/);
  });
  test('mobile: full-screen lyrics with its own transport controls; L key toggles on desktop', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 780 });
    await openLyrics(page);
    await at(page, 24.8, 900);
    await expect(page.getByRole('button', { name: 'Resume playback' })).toBeVisible();
    await page.screenshot({ path: 'e2e/screenshots/lyrics-mobile.png' });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.keyboard.press('Escape');
    await expect(page.getByRole('complementary', { name: 'Lyrics panel' })).toHaveCount(0);
    await page.keyboard.press('l');
    await expect(page.getByRole('complementary', { name: 'Lyrics panel' })).toBeVisible();
  });
});

test('performance: frame times while lyrics play and scroll; Line components do not re-render per frame', async ({ page, browserName }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openLyrics(page);
  await at(page, 4.5, 800);
  await page.evaluate(() => window.__freq.store.getState().togglePlay());   // resume: crosses 3 line changes + bg vocals
  await expect.poll(() => page.evaluate(() => window.__freq.store.getState().status)).toBe('playing');
  await page.evaluate(() => { window.__freq.frameCost = []; });
  const rendersBefore = await page.evaluate(() => window.__freq.lineRenders ?? 0);
  const stats = await page.evaluate(() => new Promise<{ frames: number; p50: number; p95: number; p99: number; max: number; over20: number; avgFps: number; tStart: number; tEnd: number }>((resolve) => {
    const d: number[] = []; let last = performance.now(); const t0 = last, tStart = window.__freq.time();
    const f = (now: number) => {
      d.push(now - last); last = now;
      if (now - t0 < 9000) requestAnimationFrame(f);
      else { d.shift(); const s = [...d].sort((a, b) => a - b), q = (p: number) => s[Math.min(s.length - 1, Math.floor(p * s.length))]!;
        resolve({ frames: d.length, p50: q(.5), p95: q(.95), p99: q(.99), max: s.at(-1)!, over20: d.filter((x) => x > 20).length, avgFps: 1000 / (d.reduce((a, b) => a + b, 0) / d.length), tStart, tEnd: window.__freq.time() }); }
    };
    requestAnimationFrame(f);
  }));
  const rendersAfter = await page.evaluate(() => window.__freq.lineRenders ?? 0);
  const cost = (await page.evaluate(() => window.__freq.frameCost ?? [])).sort((a, b) => a - b);
  const q = (p: number) => cost[Math.min(cost.length - 1, Math.floor(p * cost.length))]!;
  const report = { ...stats, scriptMsPerFrame: { samples: cost.length, p50: +q(.5).toFixed(3), p95: +q(.95).toFixed(3), max: +cost.at(-1)!.toFixed(3) }, lineRendersDuringRun: rendersAfter - rendersBefore, note: 'headless Chromium (software compositing), 1280x800, demo TTML track, 9s covering 3+ line changes and backing vocals' };
  writeFileSync('e2e/perf-report.json', JSON.stringify(report, null, 2));
  console.log('PERF', JSON.stringify(report));
  expect(stats.tEnd - stats.tStart).toBeGreaterThan(8);                       // audio really advanced ~9s
  expect(rendersAfter - rendersBefore).toBe(0);                               // zero React re-renders of lines while playing
  expect(q(.95)).toBeLessThan(browserName === 'chromium' ? 2 : 4);                                             // our JS must fit well inside a 16.7ms frame (load-independent guard)
  expect(stats.avgFps).toBeGreaterThan(8);                                    // only catches the pathological case; real fps is in the report (machine load varies)
});

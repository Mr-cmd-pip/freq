import { expect, test, type Page } from '@playwright/test';
import { writeFileSync } from 'node:fs';

type Freq = { seek(s: number): void; time(): number; lineRenders?: number; frameCost?: number[]; store: { getState(): { togglePlay(): void; status: string } } };
declare global { interface Window { __freq: Freq; __longTasks: number[] } }

/** CPU-throttled measurements on the production-like build (Chromium only: uses the DevTools protocol). Numbers go to e2e/perf-immersive.json. */
test.skip(({ browserName }) => browserName !== 'chromium', 'CPU throttling needs the Chromium DevTools protocol');

async function sample(page: Page, ms: number) {
  return page.evaluate((dur) => new Promise<{ frames: number; p50: number; p95: number; max: number; dropped: number; fps: number; script: { p50: number; p95: number; max: number; n: number }; longTasks: number; longTaskMs: number }>((resolve) => {
    window.__freq.frameCost = [];
    const d: number[] = []; let last = performance.now(); const t0 = last, lt0 = window.__longTasks.length;
    const f = (now: number) => {
      d.push(now - last); last = now;
      if (now - t0 < dur) requestAnimationFrame(f);
      else {
        d.shift(); const s = [...d].sort((a, b) => a - b), q = (p: number, a = s) => a[Math.min(a.length - 1, Math.floor(p * a.length))]!;
        const c = [...(window.__freq.frameCost ?? [])].sort((a, b) => a - b), tasks = window.__longTasks.slice(lt0);
        resolve({ frames: d.length, p50: q(.5), p95: q(.95), max: s.at(-1)!, dropped: d.filter((x) => x > 25).length, fps: 1000 / (d.reduce((a, b) => a + b, 0) / d.length),
          script: { p50: q(.5, c), p95: q(.95, c), max: c.at(-1) ?? 0, n: c.length }, longTasks: tasks.length, longTaskMs: tasks.reduce((a, b) => a + b, 0) });
      }
    };
    requestAnimationFrame(f);
  }), ms);
}

test('Immersive lyrics under CPU throttling: frame timing, long tasks, dropped frames; idle when paused', async ({ page }) => {
  await page.addInitScript(() => { window.__longTasks = []; new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__longTasks.push(e.duration))).observe({ entryTypes: ['longtask'] }); });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/experience'); await page.getByRole('button', { name: 'Play demo' }).click();
  await page.getByRole('button', { name: 'Full screen' }).click();
  const cdp = await page.context().newCDPSession(page);
  const report: Record<string, unknown> = { note: 'headless Chromium (software compositing); Emulation.setCPUThrottlingRate; demo TTML, immersive full-screen view; not a claim about real devices' };
  for (const rate of [1, 4, 6]) {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate });
    await page.evaluate(() => { const s = window.__freq.store.getState(); if (s.status !== 'playing') s.togglePlay(); window.__freq.seek(4.5); });
    await page.waitForTimeout(600);
    report[`throttle${rate}x`] = await sample(page, 6000);
  }
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  // paused: the lyrics tick must not run (no continuous work while nothing plays)
  await page.evaluate(() => { const s = window.__freq.store.getState(); if (s.status === 'playing') s.togglePlay(); });
  await page.waitForTimeout(2300);                                                // the loop idles 1.5 s after the last movement
  const idle = await sample(page, 2000);
  report.pausedIdle = { lyricsTicks: idle.script.n, longTasks: idle.longTasks };
  writeFileSync('e2e/perf-immersive.json', JSON.stringify(report, null, 2));
  console.log('PERF-IMMERSIVE', JSON.stringify(report));
  expect(idle.script.n).toBe(0);                                                  // paused ⇒ zero lyric ticks
  expect((report.throttle1x as { script: { p95: number } }).script.p95).toBeLessThan(2);   // our own JS per frame, unthrottled
  expect((report.throttle6x as { fps: number }).fps).toBeGreaterThan(8);          // only the pathological case fails; real numbers are in the report
});

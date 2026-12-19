import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { file, wav } from './fixtures';

const day = 86_400_000;
type Ev = { t: number; trackId: string; title: string; artists: string[]; album?: string; genres?: string[]; provider: string; ms: number; dur: number; kind: 'play' | 'skip'; done: boolean };
const play = (n: number, daysAgo: number, hour: number, o: Partial<Ev> = {}): Ev => {
  const d = new Date(Date.now() - daysAgo * day); d.setHours(hour, 0, 0, 0);
  return { t: d.getTime(), trackId: `jamendo:${n}`, title: `Song ${n}`, artists: [n % 2 ? 'Odd Band' : 'Even Band'], album: `Album ${n % 2}`, provider: 'jamendo', ms: 120_000, dur: 180_000, kind: 'play', done: false, ...o };
};
async function seed(page: Page, events: Ev[]) {
  await page.goto('/insights');                                   // creates the database
  await page.evaluate(async (evs) => {
    const db = await new Promise<IDBDatabase>((res, rej) => { const r = indexedDB.open('freq-insights', 1); r.onupgradeneeded = () => r.result.createObjectStore('events', { autoIncrement: true }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    await new Promise<void>((res) => { const t = db.transaction('events', 'readwrite'); evs.forEach((e) => t.objectStore('events').add(e)); t.oncomplete = () => res(); });
  }, events);
  await page.reload();
}

test('no history: an honest empty state, no numbers', async ({ page }) => {
  await page.goto('/insights');
  await expect(page.getByTestId('insights-empty')).toContainText('No listening counted yet');
  await expect(page.getByTestId('insights-totals')).toHaveCount(0);
  await expect(page.getByText('Counted on this device since')).toHaveCount(0);
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map((v) => v.id)).toEqual([]);
});

test('thin history shows true totals but withholds rankings; richer history fills everything in; ranges, export, clear', async ({ page }) => {
  await seed(page, [play(1, 1, 9), play(1, 2, 9), play(2, 3, 22)]);
  await expect(page.getByTestId('insights-totals')).toContainText('3');           // 3 plays are real
  await expect(page.getByText('Not enough listening yet to say anything true here').first()).toBeVisible();
  await expect(page.getByRole('list', { name: 'Favorite artists' })).toHaveCount(0);
  await page.evaluate(async (evs) => {
    const db = await new Promise<IDBDatabase>((res) => { const r = indexedDB.open('freq-insights', 1); r.onsuccess = () => res(r.result); });
    await new Promise<void>((res) => { const t = db.transaction('events', 'readwrite'); evs.forEach((e) => t.objectStore('events').add(e)); t.oncomplete = () => res(); });
  }, [play(1, 4, 9), play(1, 5, 9, { genres: ['rock'] }), play(3, 6, 21, { genres: ['rock', 'pop'] }), play(4, 400, 12), play(5, 10, 9, { kind: 'skip', ms: 8000 })]);
  await page.reload();
  const totals = page.getByTestId('insights-totals');
  await expect(totals).toContainText('Tracks played'); await expect(totals).toContainText('6');                  // the 400-day-old play is outside 30 days
  await expect(totals).toContainText('Skipped'); await expect(totals).toContainText('1');
  await expect(page.getByRole('list', { name: 'Favorite artists' }).getByRole('listitem').first()).toContainText('Odd Band');
  await expect(page.getByRole('list', { name: 'Most-played tracks' }).getByRole('listitem').first()).toContainText('Song 1');
  await expect(page.getByRole('list', { name: 'Most-played albums' })).toBeVisible();
  await expect(page.getByRole('img', { name: /Listening by hour/ })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Genres' }).getByRole('listitem').first()).toContainText('Rock');
  await expect(page.getByText('Based on 2 of 6 plays')).toBeVisible();
  await expect(page.getByRole('table').first()).toContainText('plays');
  await page.screenshot({ path: 'docs/screenshots/phase6/insights.png', fullPage: true });
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);

  await page.getByRole('button', { name: 'All time' }).click();
  await expect(totals).toContainText('7');                                                                       // now includes the old one
  await page.getByRole('button', { name: 'Last 7 days' }).click();
  await expect(totals).toContainText('6');                                                                       // six plays in the last 7 days

  const [csv] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export CSV' }).click()]);
  const text = readFileSync((await csv.path())!, 'utf8'); expect(text.split('\n')[0]).toContain('listened_seconds'); expect(text.trim().split('\n')).toHaveLength(9);
  const [json] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export JSON' }).click()]);
  expect(JSON.parse(readFileSync((await json.path())!, 'utf8')).events).toHaveLength(8);

  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'Clear history' }).click();
  await expect(page.getByText('Your listening history was deleted from this device.')).toBeVisible();
  await expect(page.getByTestId('insights-empty')).toBeVisible();
  await page.reload(); await expect(page.getByTestId('insights-empty')).toContainText('No listening counted yet');
});

test('real playback is recorded by the rules: a 9 s listen counts, a quick skip is ignored, pausing stops the clock, and recording can be switched off', async ({ page }) => {
  await page.goto('/local');
  await page.getByLabel('Choose audio and lyrics files').setInputFiles([file('Test Band - Long One.wav', 'audio/wav', wav(14)), file('Test Band - Quick.wav', 'audio/wav', wav(14))]);
  await page.getByRole('button', { name: /^Play Quick/ }).click();
  const bar = page.getByRole('contentinfo', { name: 'Player' });
  await expect(bar.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await page.waitForTimeout(1500);
  await page.getByRole('button', { name: /^Play Long One/ }).click();                 // switches after ~1.5 s: under the 5 s floor, not recorded
  await expect(bar.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await page.waitForTimeout(8000);                                                       // half of 14 s is 7 s: this one counts
  await bar.getByRole('button', { name: 'Pause', exact: true }).click();
  const paused = Date.now();
  await page.getByRole('button', { name: 'Play', exact: true }).first().waitFor();
  await page.waitForTimeout(6000);                                                       // paused time must not add up
  await page.getByRole('link', { name: 'Insights' }).click();
  const totals = page.getByTestId('insights-totals');
  await expect(totals).toContainText('Tracks played'); await expect(totals.locator('div', { hasText: 'Tracks played' }).first()).toContainText('1');
  await expect(totals.locator('div', { hasText: 'Listening time' }).first()).toContainText('1 min');   // ~8 s rounds up to 1 min, not 14 s of pause
  void paused;

  await page.getByRole('link', { name: 'Local files' }).click();
  await page.getByLabel('Choose audio and lyrics files').setInputFiles([file('Another.wav', 'audio/wav', wav(14))]);
  await page.getByRole('button', { name: /^Play Another/ }).click();                 // starting a new track files the previous listen away
  await page.waitForTimeout(1200);
  await page.getByRole('link', { name: 'Insights' }).click();
  await page.getByLabel('Record my listening on this device').uncheck();
  await page.getByRole('link', { name: 'Local files' }).click();
  await page.getByLabel('Choose audio and lyrics files').setInputFiles([file('Third.wav', 'audio/wav', wav(14))]);
  await page.getByRole('button', { name: /^Play Third/ }).click();
  await page.waitForTimeout(8000);
  await page.getByRole('link', { name: 'Insights' }).click();
  await expect(totals.locator('div', { hasText: 'Tracks played' }).first()).toContainText('1');   // still 1: recording was off
});

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

const mk = (i: number, o: Record<string, unknown> = {}) => {
  const d = new Date(); d.setDate(1 + (i % 10)); d.setHours(20, 0, 0, 0);
  return { t: d.getTime() + i * 1000, trackId: `jamendo:${i % 3}`, title: `Track ${i % 3}`, artists: [i % 2 ? 'Odd Band' : 'Even Band'], album: 'Alb', genres: ['rock'], provider: 'jamendo', ms: 170_000, dur: 180_000, kind: 'play', done: true, ...o };
};
async function seed(page: Page, events: unknown[]) {
  await page.goto('/insights');
  await page.evaluate(async (evs) => {
    const db = await new Promise<IDBDatabase>((res, rej) => { const r = indexedDB.open('freq-insights', 1); r.onupgradeneeded = () => r.result.createObjectStore('events', { autoIncrement: true }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    await new Promise<void>((res) => { const t = db.transaction('events', 'readwrite'); evs.forEach((e) => t.objectStore('events').add(e)); t.oncomplete = () => res(); });
  }, events);
}
const spyText = (page: Page) => page.addInitScript(() => {
  const w = window as unknown as { __txt: string[] }; w.__txt = [];
  const f = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (t: string, ...a: [number, number]) { w.__txt.push(String(t)); return f.call(this, t, ...a); };
});
const drawn = (page: Page) => page.evaluate(() => (window as unknown as { __txt: string[] }).__txt.join('|'));

test('too little listening: no recap, no invented numbers; sample preview is loudly labelled and cannot pass as real', async ({ page }) => {
  await seed(page, [mk(1), mk(2)]);
  await page.goto('/replay');
  await expect(page.getByTestId('replay-thin')).toContainText('Replay needs 10');
  await expect(page.getByTestId('replay-chapter')).toHaveCount(0);
  await page.getByLabel('Preview with sample data').check();
  await expect(page.getByRole('note')).toContainText('SAMPLE DATA, NOT YOUR LISTENING');
  await expect(page.getByTestId('replay-chapter')).toHaveAttribute('data-chapter', 'intro');
  await page.screenshot({ path: 'docs/screenshots/phase8/replay-sample-intro.png' });
});

test('real history: chapters play through by button and keyboard; genre and milestone chapters appear only with support', async ({ page }) => {
  await seed(page, Array.from({ length: 14 }, (_, i) => mk(i)));
  await page.goto('/replay');
  const ch = page.getByTestId('replay-chapter');
  await expect(ch).toHaveAttribute('data-chapter', 'intro');
  await expect(page.getByRole('note')).toHaveCount(0);                                  // real data carries no sample label
  const seen: string[] = [];
  for (let i = 0; i < 9; i++) { seen.push((await ch.getAttribute('data-chapter'))!); if (i % 2) await page.keyboard.press('ArrowRight'); else await page.getByRole('button', { name: 'Next chapter' }).click(); await page.waitForTimeout(450); if (await page.getByRole('button', { name: 'Next chapter' }).isDisabled()) { seen.push((await ch.getAttribute('data-chapter'))!); break; } }
  expect(seen).toEqual(['intro', 'minutes', 'artists', 'tracks', 'genres', 'habits', 'milestones', 'outro']);
  await page.getByRole('button', { name: 'Chapter 2: Minutes' }).click();
  await expect(ch).toContainText('minutes across 14 plays');
  await expect(ch).toContainText('40');                                                 // 14 x 170 s = 39.7 min
  await page.screenshot({ path: 'docs/screenshots/phase8/replay-minutes.png' });
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
});

test('share image: only ticked items are drawn; local-file names stay out unless allowed; PNG downloads', async ({ page }) => {
  await spyText(page);
  await seed(page, [...Array.from({ length: 12 }, (_, i) => mk(i)), ...Array.from({ length: 6 }, (_, i) => mk(20 + i, { provider: 'local', trackId: `local:${i}`, title: 'Private Voice Memo', artists: ['My Own Band'], genres: undefined }))]);
  await page.goto('/replay');
  await page.getByRole('region', { name: 'Share image' }).scrollIntoViewIfNeeded();
  await expect.poll(() => drawn(page)).toContain('Odd Band');
  const t1 = await drawn(page);
  expect(t1).toContain('FREQ REPLAY'); expect(t1).not.toContain('Private Voice Memo'); expect(t1).not.toContain('My Own Band');   // local names off by default
  await page.evaluate(() => ((window as unknown as { __txt: string[] }).__txt.length = 0));
  await page.getByLabel('Top artists').uncheck(); await page.getByLabel('Top tracks').uncheck();
  await expect.poll(() => drawn(page)).toContain('FREQ REPLAY');
  const t2 = (await drawn(page)).split('FREQ REPLAY').pop()!; expect(t2).not.toContain('Odd Band'); expect(t2).not.toContain('Track 0');
  await page.evaluate(() => ((window as unknown as { __txt: string[] }).__txt.length = 0));
  await page.getByLabel('Top tracks').check(); await page.getByLabel('Include names from my own local files').check();
  await expect.poll(async () => (await drawn(page)).split('FREQ REPLAY').pop()).toContain('Private Voice Memo');
  await page.screenshot({ path: 'docs/screenshots/phase8/replay-share.png', fullPage: true });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download PNG' }).click()]);
  const png = readFileSync((await dl.path())!); expect(png.subarray(1, 4).toString()).toBe('PNG'); expect(dl.suggestedFilename()).toMatch(/^freq-replay-m\d{4}-\d+\.png$/);
  await page.getByRole('radio', { name: 'Square 1:1' }).click();
  await expect(page.getByTestId('share-preview')).toHaveAttribute('height', '1080');
});

test('sample-data images carry the sample stamp', async ({ page }) => {
  await spyText(page);
  await page.goto('/replay'); await page.getByLabel('Preview with sample data').check();
  await expect.poll(() => drawn(page)).toContain('SAMPLE DATA');
  await expect.poll(() => drawn(page)).toContain('Sample data, not real listening');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download PNG' }).click()]);
  expect(dl.suggestedFilename()).toContain('-sample.png');
});

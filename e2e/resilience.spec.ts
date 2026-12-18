import { expect, test } from '@playwright/test';

test('a page file that fails to load: one automatic reload, then a clear message; recovery works once the file is reachable', async ({ page }) => {
  let blocked = true;
  await page.route(/(\/src\/pages\/Settings\.tsx|\/assets\/Settings-[^/]*\.js)/,   // dev serves the source file, the production build a hashed chunk
    (r) => (blocked ? r.abort() : r.continue()));
  await page.goto('/settings');   // direct visit: the lazy page cannot load
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('Couldn’t load this page', { timeout: 15000 });   // after the single automatic reload attempt
  await expect(alert.getByRole('link', { name: 'Go home' })).toBeVisible();
  blocked = false;
  await alert.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible({ timeout: 15000 });
});

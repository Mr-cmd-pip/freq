import { defineConfig } from '@playwright/test';

const chromiumArgs = { launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] } };

// Demo catalog + in-memory DB so e2e is offline and deterministic.
export default defineConfig({
  testDir: 'e2e',
  // 'app' runs against the dev server; 'pwa' runs against the production build (the service worker only registers there).
  projects: [
    { name: 'app', testIgnore: /pwa\.spec/, use: { ...chromiumArgs, serviceWorkers: 'block' } },
    // Cross-browser runs of the same specs: `npx playwright test --project=firefox` / `--project=webkit`.
    { name: 'firefox', testIgnore: /pwa\.spec/, use: { browserName: 'firefox', serviceWorkers: 'block' } },
    { name: 'webkit', testIgnore: /pwa\.spec/, use: { browserName: 'webkit', serviceWorkers: 'block' } },
    { name: 'pwa', testMatch: /pwa\.spec/, use: { baseURL: 'http://127.0.0.1:4173', ...chromiumArgs } },
  ], timeout: 60_000, retries: 0, reporter: [['list']],
  // The service worker exists only in the production build and has its own tests (pwa project). Where it is active it answers fetches itself, so page.route mocks in the other specs would not see them (WebKit).
  use: { baseURL: process.env.E2E_PROD ? 'http://127.0.0.1:4173' : 'http://localhost:5173', trace: 'retain-on-failure' },
  webServer: [
    // The API runs as the real Pages Function (workerd + local D1), with a fresh database each run.
    { command: 'rm -rf .wrangler/e2e && mkdir -p apps/web/dist && npx wrangler d1 migrations apply DB --local --persist-to .wrangler/e2e && npx wrangler pages dev apps/web/dist --port 8787 --persist-to .wrangler/e2e --binding OFFLINE_DEMO=true', url: 'http://127.0.0.1:8787/api/health', reuseExistingServer: false, timeout: 120_000 },
    { command: 'npx vite build --mode e2e && npx vite preview --mode e2e --port 4173 --strictPort --host 127.0.0.1', cwd: 'apps/web', url: 'http://127.0.0.1:4173', reuseExistingServer: false, timeout: 120_000 },
    { command: 'npx vite --mode e2e --port 5173 --strictPort', cwd: 'apps/web', url: 'http://localhost:5173', reuseExistingServer: false },
  ],
});

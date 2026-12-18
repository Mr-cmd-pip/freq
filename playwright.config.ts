import { defineConfig } from '@playwright/test';

// Demo catalog + in-memory DB so e2e is offline and deterministic.
export default defineConfig({
  testDir: 'e2e',
  // 'app' runs against the dev server; 'pwa' runs against the production build (the service worker only registers there).
  projects: [
    { name: 'app', testIgnore: /pwa\.spec/ },
    { name: 'pwa', testMatch: /pwa\.spec/, use: { baseURL: 'http://127.0.0.1:4173' } },
  ], timeout: 60_000, retries: 0, reporter: [['list']],
  use: { baseURL: 'http://localhost:5173', launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] }, trace: 'retain-on-failure' },
  webServer: [
    { command: 'OFFLINE_DEMO=true DATABASE_PATH=:memory: PORT=8787 npm run start -w @freq/api', url: 'http://localhost:8787/api/health', reuseExistingServer: false },
    { command: 'npx vite build --mode e2e && npx vite preview --mode e2e --port 4173 --strictPort --host 127.0.0.1', cwd: 'apps/web', url: 'http://127.0.0.1:4173', reuseExistingServer: false, timeout: 120_000 },
    { command: 'npx vite --mode e2e --port 5173 --strictPort', cwd: 'apps/web', url: 'http://localhost:5173', reuseExistingServer: false },
  ],
});

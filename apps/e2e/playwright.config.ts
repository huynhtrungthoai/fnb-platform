import { defineConfig, devices } from '@playwright/test';

import { ADMIN_URL, API_URL, apiEnv, E2E_PORTS, POS_URL, REPO_ROOT } from './scripts/e2e-env.ts';

const viteEnv = { VITE_API_URL: API_URL };

/**
 * E2E of the whole sale flow (M7-08, plans/41-testing.md). Runs against its own servers on ports
 * 4100/5183/5184 and the `<name>_e2e` database prepared by `scripts/prepare-e2e.ts`; never against
 * `pnpm dev` or the dev data. Printers use the preview transport (no hardware).
 */
export default defineConfig({
  testDir: './tests',
  // Runs once the servers are up (Playwright starts `webServer` before global setup).
  globalSetup: './tests/warm-up.ts',
  testMatch: '**/*.e2e.ts',
  // One flow, steps depend on each other and share one database.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 180_000,
  expect: { timeout: 15_000 },
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  outputDir: 'test-results',
  use: {
    trace: 'retain-on-failure',
    navigationTimeout: 60_000,
    screenshot: 'only-on-failure',
    locale: 'vi-VN',
    timezoneId: 'Asia/Ho_Chi_Minh',
    // The installed Chrome by default; `E2E_BROWSER_CHANNEL=chromium` after
    // `pnpm --filter @fnb/e2e exec playwright install chromium`.
    ...devices['Desktop Chrome'],
    channel: process.env.E2E_BROWSER_CHANNEL ?? 'chrome',
  },
  webServer: [
    {
      name: 'api',
      command: 'node dist/main.js',
      cwd: `${REPO_ROOT}/apps/api`,
      url: `${API_URL}/health`,
      env: apiEnv(),
      reuseExistingServer: false,
      timeout: 60_000,
      gracefulShutdown: { signal: 'SIGTERM', timeout: 5_000 },
    },
    {
      name: 'admin',
      command: `pnpm exec vite --port ${String(E2E_PORTS.admin)} --strictPort`,
      cwd: `${REPO_ROOT}/apps/admin`,
      url: ADMIN_URL,
      env: viteEnv,
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      name: 'pos',
      command: `pnpm exec vite --port ${String(E2E_PORTS.pos)} --strictPort`,
      cwd: `${REPO_ROOT}/apps/pos`,
      url: POS_URL,
      env: viteEnv,
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});

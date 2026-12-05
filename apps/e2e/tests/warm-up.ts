import { chromium } from '@playwright/test';

import { ADMIN_URL, POS_URL } from '../scripts/e2e-env.ts';

/**
 * Loads both web apps once before the test: a Vite dev server that has just started optimizes its
 * dependencies on the first visit and reloads the page, which a test step would take for a hang.
 */
export default async function warmUp(): Promise<void> {
  const browser = await chromium.launch({ channel: process.env.E2E_BROWSER_CHANNEL ?? 'chrome' });
  try {
    const page = await browser.newPage();
    for (const url of [ADMIN_URL, POS_URL]) {
      await page.goto(url, { waitUntil: 'networkidle', timeout: 120_000 });
      // A reload after optimization lands here too; wait for it to settle.
      await page.waitForLoadState('networkidle', { timeout: 120_000 });
    }
  } finally {
    await browser.close();
  }
}

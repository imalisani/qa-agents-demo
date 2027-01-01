import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './dashboard-tests',
  fullyParallel: true,
  workers: 2,
  retries: 0,
  timeout: 30_000,
  reporter: [['list'], ['json', { outputFile: 'test-results/quality-dashboard/playwright.json' }]],
  outputDir: 'test-results/quality-dashboard/diagnostics',
  use: { ...devices['Desktop Chrome'], baseURL: 'http://127.0.0.1:4179', trace: 'retain-on-failure', channel: 'chromium', launchOptions: { chromiumSandbox: true } },
  webServer: { command: 'node dashboard/serve.mjs', url: 'http://127.0.0.1:4179/dashboard/', reuseExistingServer: false },
});

import os from 'node:os';
import { defineConfig, devices } from '@playwright/test';

const useEdge = process.env.COUNTERSHOT_BROWSER_CHANNEL === 'msedge';
const channel = useEdge ? 'msedge' : 'chrome';
const envWorkers = process.env.COUNTERSHOT_PLAYWRIGHT_WORKERS;
const parsedWorkers = envWorkers && /^[1-9]\d*$/.test(envWorkers) ? Number(envWorkers) : undefined;
const defaultWorkers = process.env.CI
  ? 2
  : Math.max(2, Math.min(6, Math.floor(os.cpus().length / 2) || 4));

export default defineConfig({
  testDir: './tests/browser',
  outputDir: './test-results',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  workers: parsedWorkers ?? defaultWorkers,
  testMatch: [
    'workspaces.spec.ts',
    'keepsake.spec.ts',
    'follow-up.spec.ts',
    'owners.spec.ts',
    'review.spec.ts',
    'demo-entry.spec.ts',
    'sample.spec.ts',
    'request.spec.ts',
    'benchmark.spec.ts',
    'session.spec.ts',
    '*.spec.ts',
  ],
  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report', open: 'never' }],
  ],
  use: {
    channel,
    trace: 'off',
    video: 'off',
    screenshot: 'only-on-failure',
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
  },
  projects: [
    {
      name: `laptop-${channel}`,
      use: {
        ...(useEdge ? devices['Desktop Edge'] : devices['Desktop Chrome']),
        channel,
        viewport: { width: 1280, height: 800 },
      },
    },
    {
      name: `phone-${channel}`,
      use: {
        ...devices['Pixel 7'],
        channel,
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
});

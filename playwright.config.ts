import { defineConfig, devices } from '@playwright/test';

const useEdge = process.env.COUNTERSHOT_BROWSER_CHANNEL === 'msedge';
const channel = useEdge ? 'msedge' : 'chrome';

export default defineConfig({
  testDir: './tests/browser',
  outputDir: './test-results',
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  workers: 1,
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

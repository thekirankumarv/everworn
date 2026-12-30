import { defineConfig, devices } from '@playwright/test';

const chrome = {
  channel: 'chrome',
  launchOptions: { args: ['--enable-unsafe-webgpu', '--enable-gpu', '--use-angle=metal'] },
};

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: 4,
  timeout: 40_000,
  use: { baseURL: 'http://localhost:3371', actionTimeout: 10_000 },
  projects: [
    { name: 'desktop', use: { ...chrome, viewport: { width: 1440, height: 900 } } },
    { name: 'phone', use: { ...devices['Pixel 7'], ...chrome } },
    { name: 'iphone', use: devices['iPhone 15'] },
  ],
  webServer: { command: 'npm start', url: 'http://localhost:3371', reuseExistingServer: true },
});

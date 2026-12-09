import { existsSync } from 'node:fs';
import { defineConfig } from '@playwright/test';

// Use the preinstalled Chromium when this machine has one at the usual place; CI is unaffected.
const LOCAL_CHROMIUM = '/opt/pw-browsers/chromium';
const executablePath = existsSync(LOCAL_CHROMIUM) ? LOCAL_CHROMIUM : undefined;

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:4199',
    viewport: { width: 360, height: 800 },
    launchOptions: executablePath ? { executablePath } : {},
  },
  webServer: {
    command: 'npm run preview -- --port 4199 --strictPort --bypass-lock',
    url: 'http://localhost:4199/Coffee/',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});

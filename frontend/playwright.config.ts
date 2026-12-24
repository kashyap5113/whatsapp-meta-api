import { defineConfig, devices } from '@playwright/test'

/**
 * Runs against a production build and a throwaway demo workspace. Run `npm run build` first.
 * Nothing here talks to Meta: with no account connected, the tests check that the app says so.
 */
const python = process.env.PYTHON ?? (process.platform === 'win32' ? '.venv\\Scripts\\python' : '.venv/bin/python')

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  timeout: 45_000,
  workers: 2,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: { actionTimeout: 10_000, baseURL: 'http://localhost:3000', trace: 'on-first-retry', channel: process.env.CI ? undefined : 'chrome' },
  projects: [
    { name: 'setup', testMatch: /auth\.setup\.ts/ },
    { name: 'desktop', use: { ...devices['Desktop Chrome'], channel: process.env.CI ? undefined : 'chrome', storageState: 'e2e/.auth/state.json' }, dependencies: ['setup'], testIgnore: /mobile/ },
    { name: 'mobile', use: { ...devices['Pixel 7'], channel: process.env.CI ? undefined : 'chrome', storageState: 'e2e/.auth/state.json' }, dependencies: ['setup'], testMatch: /mobile/ },
  ],
  webServer: [
    { command: `${python} dev.py`, cwd: '../backend', url: 'http://127.0.0.1:8000/api/health', reuseExistingServer: !process.env.CI, timeout: 120_000 },
    { command: 'npm run start', url: 'http://localhost:3000/login', reuseExistingServer: !process.env.CI, timeout: 60_000 },
  ],
})

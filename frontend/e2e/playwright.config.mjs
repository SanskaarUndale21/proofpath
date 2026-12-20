// End-to-end tests. Run against local servers: API on :8000 and web on :5173 (start both first, see README),
// or set E2E_BASE_URL. Locally uses the installed Edge or Chrome (E2E_CHANNEL=msedge|chrome); CI uses Playwright's Chromium.
import { defineConfig, devices } from '@playwright/test'

const channel = process.env.E2E_CHANNEL || (process.env.CI ? undefined : 'msedge')

export default defineConfig({
  testDir: '.',
  testMatch: /.*\.spec\.mjs$/,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never', outputFolder: 'report' }]] : [['list']],
  outputDir: 'results',
  use: {
    baseURL: process.env.E2E_BASE_URL || 'http://localhost:5173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    viewport: { width: 1280, height: 860 },
    launchOptions: { args: ['--mute-audio'] },   // never play sound from test pages (interview voice, TTS)
    ...(channel ? { channel } : {}),
  },
  projects: [{ name: 'desktop', use: { ...devices['Desktop Chrome'], ...(channel ? { channel } : {}) } }],
})

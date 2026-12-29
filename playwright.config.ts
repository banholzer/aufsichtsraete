import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'tests',
  testMatch: '*.spec.ts',
  fullyParallel: true,
  workers: 4,
  timeout: 30_000,
  reporter: 'line',
  use: { baseURL: 'http://localhost:4190', channel: process.env.CI ? undefined : 'chrome' },
  // --bypass-lock: Daneben darf eine Vorschau im LAN laufen, beide lesen nur dist/.
  webServer: { command: 'npx vite preview --port 4190 --strictPort --bypass-lock', url: 'http://localhost:4190', reuseExistingServer: false },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'iphone', use: { viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } },
  ],
})

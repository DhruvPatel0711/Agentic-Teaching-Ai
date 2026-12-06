import { defineConfig } from '@playwright/test'

// Tests the production build (what a user gets), not the dev server. Uses the Microsoft Edge that
// Windows already has, so no browser download is needed.
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  use: { baseURL: 'http://localhost:4173', channel: 'msedge' },
  webServer: { command: 'npm run build && npx vite preview --port 4173 --strictPort', url: 'http://localhost:4173', reuseExistingServer: true, timeout: 180_000 },
})

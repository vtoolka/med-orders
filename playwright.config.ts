import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests',
  timeout: 45000,
  use: {
    baseURL: 'http://localhost:4173/med-orders/',
    locale: 'ru-RU',
    launchOptions: { executablePath: process.env.CHROMIUM },
  },
  webServer: {
    command: 'npm run build && npx vite preview --host localhost --strictPort --bypass-lock',
    gracefulShutdown: { signal: 'SIGTERM', timeout: 3000 },
    url: 'http://localhost:4173/med-orders/',
    reuseExistingServer: false,
  },
})

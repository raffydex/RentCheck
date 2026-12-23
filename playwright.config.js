import { defineConfig, devices } from '@playwright/test'

const port = 4173

export default defineConfig({
  testDir: './tests/ui',
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 430, height: 932 } },
    },
  ],
  webServer: {
    command:
      'rm -rf test-artifacts && mkdir -p test-artifacts && node server/index.js > test-artifacts/api.log 2>&1',
    url: `http://127.0.0.1:${port}/api/health`,
    reuseExistingServer: false,
    timeout: 30000,
    env: {
      NODE_ENV: 'test',
      API_HOST: '127.0.0.1',
      API_PORT: String(port),
      DATABASE_PATH: 'test-artifacts/rentcheck.db',
      UPLOADS_DIR: 'test-artifacts/uploads',
      AUTH_SECRET: 'ui-test-secret',
      RESEND_API_KEY: '',
      EMAIL_FROM: 'RentCheck <ui-test@example.com>',
    },
  },
})

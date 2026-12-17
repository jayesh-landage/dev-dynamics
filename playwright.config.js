import { defineConfig } from '@playwright/test';

const TEST_PORT = 5078;
const CLIENT_PORT = 5179;

export default defineConfig({
  testDir: './e2e',
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: `http://127.0.0.1:${CLIENT_PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'npm --prefix server run start',
      url: `http://127.0.0.1:${TEST_PORT}/api/health`,
      reuseExistingServer: !process.env.CI,
      env: {
        ...process.env,
        NODE_ENV: 'test',
        PORT: String(TEST_PORT),
        MONGODB_URI:
          process.env.E2E_MONGODB_URI || 'mongodb://127.0.0.1:27017/devdynamics_e2e_pw',
        CLIENT_URL: `http://127.0.0.1:${CLIENT_PORT}`,
        JWT_ACCESS_SECRET: 'e2e-playwright-access-secret-1234567890',
        JWT_REFRESH_SECRET: 'e2e-playwright-refresh-secret-1234567890',
        EMBEDDING_PROVIDER: 'none',
        E2E_FAKE_LLM: 'true',
        E2E_FAKE_EMBEDDER: 'true',
      },
    },
    {
      command: `npm --prefix client run dev -- --port ${CLIENT_PORT} --host 127.0.0.1`,
      url: `http://127.0.0.1:${CLIENT_PORT}`,
      reuseExistingServer: !process.env.CI,
      env: {
        ...process.env,
        VITE_API_URL: `http://127.0.0.1:${TEST_PORT}/api`,
        VITE_SOCKET_URL: `http://127.0.0.1:${TEST_PORT}`,
        VITE_YJS_URL: `ws://127.0.0.1:${TEST_PORT}/yjs`,
      },
    },
  ],
});

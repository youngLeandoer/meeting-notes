import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:4197';
export default defineConfig({
  testDir: './e2e',
  use: { baseURL, locale: 'ru-RU', trace: 'retain-on-failure' },
  webServer: {
    command: 'node dist/server/main.js',
    env: { HOST: '127.0.0.1', PORT: '4197', LLM_PROVIDER: 'deepseek', DEEPSEEK_API_KEY: '' },
    url: baseURL,
    reuseExistingServer: false,
  },
});

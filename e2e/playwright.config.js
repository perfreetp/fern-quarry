// @ts-check
const { defineConfig } = require('@playwright/test');
const path = require('node:path');

module.exports = defineConfig({
  testDir: './tests',
  timeout: 45000,
  workers: 1,
  retries: 0,
  reporter: [
    ['list'],
    ['json', { outputFile: path.join(__dirname, 'test-results', 'results.json') }],
  ],
  globalSetup: require.resolve('./global-setup.js'),
  use: {
    baseURL: 'http://localhost:8300',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: `node "${path.join(__dirname, '..', 'server', 'index.js')}"`,
    url: 'http://localhost:8300/api/health',
    env: { TEST: '1', PORT: '8300' },
    reuseExistingServer: false,
    timeout: 30000,
  },
});

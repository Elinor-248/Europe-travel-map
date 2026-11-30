import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  use: {
    baseURL: 'http://localhost:5173/Europe-travel-map/',
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'mobile', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
  webServer: [
    // 開發版
    {
      command: 'npm run dev -- --port 5173 --strictPort',
      url: 'http://localhost:5173/Europe-travel-map/',
      reuseExistingServer: true,
    },
    // 正式版（和 GitHub Pages 上一樣的建置結果），給 prod.spec.js 用
    {
      command: 'npm run build && npm run preview -- --port 4173 --strictPort',
      url: 'http://localhost:4173/Europe-travel-map/',
      reuseExistingServer: false,
    },
  ],
});

// 里程碑 6：用「正式版」（npm run build 的結果）在 GitHub Pages 的網址路徑 /Europe-travel-map/ 下跑一次
// 確認部署後資料、字型、地圖、分享連結都正常
import { test, expect } from '@playwright/test';
import fs from 'node:fs';

const PROD = 'http://localhost:4173/Europe-travel-map/';

test('正式版：在 /Europe-travel-map/ 路徑下可以正常開啟、分享連結有效、沒有錯誤', async ({ page }, info) => {
  const errors = [];
  const failed = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (r) => r.status() >= 400 && failed.push(`${r.status()} ${r.url()}`));

  await page.goto(`${PROD}#country=AUT`);
  await page.waitForFunction(() => window.__travelMap?.deck?.isInitialized && window.__travelMap.deck.layerManager?.layers?.every((l) => l.isLoaded));
  await page.waitForFunction(() => window.__travelMap.routeInfo().progress >= 1);
  await expect(page.locator('#panel h1')).toHaveText('奧地利・維也納');
  await expect(page.locator('.total-eur')).toHaveText('€460–660');
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(800);
  await page.screenshot({ path: `tests/screenshots/m6-${info.project.name}-prod-AUT.png` });

  expect(failed, `不應該有讀不到的檔案：\n${failed.join('\n')}`).toEqual([]);
  expect(errors, `console 不應有錯誤：\n${errors.join('\n')}`).toEqual([]);
});

test('正式版的檔案路徑都以 /Europe-travel-map/ 開頭（GitHub Pages 需要）', () => {
  const html = fs.readFileSync('dist/index.html', 'utf8');
  const refs = [...html.matchAll(/(?:src|href)="(\/[^"]*)"/g)].map((m) => m[1]);
  expect(refs.length).toBeGreaterThan(0);
  for (const r of refs) expect(r.startsWith('/Europe-travel-map/'), r).toBe(true);
  expect(fs.existsSync('dist/data/trips.json')).toBe(true);
  expect(fs.existsSync('dist/data/europe.geojson')).toBe(true);
});

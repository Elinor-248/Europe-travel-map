// 單一檔案版（dist-single/index.html）：放在網站上、或直接用瀏覽器打開檔案，都要能正常使用
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const ON_SITE = 'http://localhost:4174/Europe-travel-map/';
const AS_FILE = `file://${path.resolve('dist-single/index.html')}`;

test('單一檔案只有 index.html，裡面包含程式、樣式和資料', () => {
  expect(fs.readdirSync('dist-single')).toEqual(['index.html']);
  const html = fs.readFileSync('dist-single/index.html', 'utf8');
  expect(html).toContain('<script type="module">');
  expect(html).toContain('data-file="trips.json"');
  expect(html).toContain('data-file="europe.geojson"');
  expect(html).not.toMatch(/(?:src|href)="\.\/assets\//);
});

for (const [where, base] of [
  ['放在網站上', ON_SITE],
  ['直接打開檔案', AS_FILE],
]) {
  test(`${where}：地圖、選取、路線、面板都正常，沒有錯誤`, async ({ page }, info) => {
    const errors = [];
    const requests = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('request', (r) => requests.push(r.url()));

    await page.goto(`${base}#country=CZE`);
    await page.waitForFunction(() => window.__travelMap?.deck?.isInitialized && window.__travelMap.deck.layerManager?.layers?.every((l) => l.isLoaded));
    await page.waitForFunction(() => window.__travelMap.routeInfo().progress >= 1);
    await expect(page.locator('#panel h1')).toHaveText('捷克・布拉格');
    await expect(page.locator('.total-eur')).toHaveText('€180–340');
    await expect(page.locator('.city-label:not(.city-label--origin)')).toHaveText('布拉格');

    // 換一國也正常（資料是從網頁裡讀的）
    await page.evaluate(() => window.__travelState.select('SWE'));
    await expect(page.locator('#panel h1')).toHaveText('瑞典・斯德哥爾摩');

    // 除了 Google 字型，不應該再去下載其他檔案（資料、程式都在 index.html 裡）
    const others = requests.filter((u) => !u.startsWith(base.split('#')[0]) && !/fonts\.(googleapis|gstatic)\.com/.test(u) && !u.startsWith('data:'));
    expect(others, `不應該下載其他檔案：\n${others.join('\n')}`).toEqual([]);
    expect(requests.some((u) => /\/data\/(trips\.json|europe\.geojson)/.test(u)), '不應該去下載資料檔').toBe(false);

    await page.evaluate(() => window.__travelState.select('CZE'));
    await page.waitForFunction(() => window.__travelMap.routeInfo().progress >= 1);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(1000);
    await page.screenshot({ path: `tests/screenshots/single-${info.project.name}-${where === '放在網站上' ? 'site' : 'file'}-CZE.png` });
    expect(errors, `console 不應有錯誤：\n${errors.join('\n')}`).toEqual([]);
  });
}

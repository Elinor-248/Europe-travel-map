// 里程碑 6：不支援 WebGL 時的文字版目的地清單、鍵盤操作
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { formatEur, tripCost } from '../../src/derive.js';

const trips = JSON.parse(fs.readFileSync('public/data/trips.json', 'utf8'));
const codes = Object.keys(trips.destinations);

// 模擬「這台裝置不支援 WebGL」：讓瀏覽器拿不到 WebGL 畫布
async function disableWebGL(page) {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      if (/webgl/i.test(type)) return null;
      return original.call(this, type, ...args);
    };
  });
}

test('不支援 WebGL：不顯示地圖，只顯示文字版目的地清單，點了看得到完整資訊', async ({ page }, info) => {
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  await disableWebGL(page);
  await page.goto('./');

  await expect(page.locator('body')).toHaveClass(/no-webgl/);
  await expect(page.locator('#map')).toBeHidden();
  await expect(page.locator('#panel')).toContainText('你的裝置無法顯示 3D 地圖');
  const buttons = page.locator('.dest-btn');
  await expect(buttons).toHaveCount(codes.length);
  await expect(buttons.first()).toContainText(`${trips.destinations[codes[0]].countryZh}・${trips.destinations[codes[0]].city.zh}`);
  await expect(buttons.first()).toContainText(formatEur(tripCost(trips.destinations[codes[0]]).total));
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `tests/screenshots/m6-${info.project.name}-nowebgl-list.png` });

  // 點奧地利 → 完整資訊（手機也全部展開，不是抽屜）、網址更新
  await page.getByRole('button', { name: /奧地利/ }).click();
  await expect(page.locator('#panel h1')).toHaveText('奧地利・維也納');
  await expect(page.locator('#segment-out')).toBeVisible();
  await expect(page.locator('.sources')).toBeVisible();
  expect(await page.evaluate(() => location.hash)).toBe('#country=AUT');
  await page.screenshot({ path: `tests/screenshots/m6-${info.project.name}-nowebgl-AUT.png` });

  // 回到清單
  await page.getByRole('button', { name: '回到目的地清單' }).click();
  await expect(buttons).toHaveCount(codes.length);
  expect(await page.evaluate(() => location.hash)).toBe('');

  // 分享連結一樣有效
  await page.goto('./#country=SWE');
  await expect(page.locator('#panel h1')).toHaveText('瑞典・斯德哥爾摩');
  expect(errors, `console 不應有錯誤：\n${errors.join('\n')}`).toEqual([]);
});

test('鍵盤：Tab 到目的地清單、Enter 選取、焦點移到目的地標題、Esc 回到清單', async ({ page }, info) => {
  test.skip(info.project.name === 'mobile', '手機沒有實體鍵盤');
  await page.goto('./');
  await page.waitForFunction(() => window.__travelMap?.deck?.isInitialized);

  // 一直按 Tab，直到焦點落在第一個目的地按鈕
  let found = false;
  for (let i = 0; i < 15 && !found; i++) {
    await page.keyboard.press('Tab');
    found = await page.evaluate(() => document.activeElement?.classList.contains('dest-btn'));
  }
  expect(found, '用 Tab 可以走到目的地清單').toBe(true);
  // 往下走兩個 → 第三個目的地
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  const code = await page.evaluate(() => document.activeElement.dataset.code);
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => window.__travelState.selected)).toBe(code);
  await expect(page.locator('#panel h1')).toBeFocused();

  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => window.__travelState.selected)).toBeNull();
});

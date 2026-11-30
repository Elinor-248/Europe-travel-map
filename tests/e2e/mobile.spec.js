// 里程碑 6：手機底部抽屜與觸控手勢（只在手機尺寸跑）
import { test, expect } from '@playwright/test';
import { ELEVATION } from '../../src/style.js';

test.beforeEach(({}, info) => {
  test.skip(info.project.name !== 'mobile', '只在手機尺寸檢查');
});

async function waitForMap(page) {
  await page.waitForFunction(() => window.__travelMap?.deck?.isInitialized && window.__travelMap.deck.layerManager?.layers?.length > 0);
  await page.waitForFunction(() => window.__travelMap.deck.layerManager.layers.every((l) => l.isLoaded));
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(600);
}
const view = (page) =>
  page.evaluate(() => {
    const v = window.__travelMap.deck.getViewports()[0];
    return { lon: v.longitude, lat: v.latitude, zoom: v.zoom };
  });

test('抽屜預設只露出目的地和總費用，按「展開」才看得到其他內容', async ({ page }) => {
  await page.goto('./#country=CZE');
  await waitForMap(page);
  const panel = page.locator('#panel');

  // 收合：看得到目的地、總費用（歐元＋台幣）；看不到交通、景點等
  await expect(panel.locator('h1')).toBeVisible();
  await expect(panel.locator('.total-eur')).toHaveText('€180–340');
  await expect(panel.locator('.total-twd')).toBeVisible();
  await expect(panel.locator('#segment-out')).toBeHidden();
  await expect(panel.locator('.highlights')).toBeHidden();
  const toggle = page.locator('.panel-toggle');
  await expect(toggle).toHaveText('展開');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');

  // 抽屜在畫面下方，地圖在上面；抽屜不超過畫面一半
  const panelBox = await panel.boundingBox();
  const mapBox = await page.locator('#map').boundingBox();
  expect(panelBox.y + panelBox.height).toBeCloseTo(844, 0);
  expect(panelBox.height).toBeLessThan(844 / 2);
  expect(mapBox.y + mapBox.height).toBeLessThanOrEqual(panelBox.y + 1);

  // 布拉格在地圖可見的範圍內（沒有被抽屜擋住）
  await page.waitForFunction(() => window.__travelMap.routeInfo().progress >= 1);
  await page.waitForTimeout(800);
  const prague = await page.evaluate((z) => {
    const deck = window.__travelMap.deck;
    const [x, y] = deck.getViewports()[0].project([14.4378, 50.0755, z]);
    const r = deck.getCanvas().getBoundingClientRect();
    return { x: x + r.left, y: y + r.top };
  }, ELEVATION.base * ELEVATION.selectedMultiplier);
  expect(prague.y).toBeLessThan(panelBox.y);
  expect(prague.y).toBeGreaterThan(mapBox.y);
  await page.screenshot({ path: 'tests/screenshots/m6-mobile-drawer-closed.png' });

  // 展開
  await toggle.click();
  await expect(toggle).toHaveText('收合');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(panel.locator('#segment-out')).toBeVisible();
  await expect(page.locator('.map-legend')).toBeHidden();
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'tests/screenshots/m6-mobile-drawer-open.png' });

  // 收合回去
  await toggle.click();
  await expect(panel.locator('#segment-out')).toBeHidden();
  await expect(page.locator('.map-legend')).toBeVisible();
});

test('觸控：一指拖曳移動地圖、兩指縮放、點一下選國家', async ({ page }) => {
  await page.goto('./');
  await waitForMap(page);
  const cdp = await page.context().newCDPSession(page);
  const box = await page.locator('#map').boundingBox();
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });

  // 一指拖曳
  const v0 = await view(page);
  await touch('touchStart', [[cx, cy]]);
  for (let i = 1; i <= 10; i++) await touch('touchMove', [[cx - i * 12, cy - i * 6]]);
  await touch('touchEnd', []);
  await page.waitForTimeout(500);
  const v1 = await view(page);
  expect(Math.abs(v1.lon - v0.lon) + Math.abs(v1.lat - v0.lat), '一指拖曳後地圖要移動').toBeGreaterThan(0.5);

  // 兩指往外張開＝放大
  await touch('touchStart', [
    [cx - 20, cy],
    [cx + 20, cy],
  ]);
  for (let i = 1; i <= 10; i++) {
    await touch('touchMove', [
      [cx - 20 - i * 8, cy],
      [cx + 20 + i * 8, cy],
    ]);
  }
  await touch('touchEnd', []);
  await page.waitForTimeout(500);
  const v2 = await view(page);
  expect(v2.zoom, '兩指張開要放大').toBeGreaterThan(v1.zoom + 0.3);

  // 點一下捷克 → 選取
  await page.goto('./');
  await waitForMap(page);
  const cz = await page.evaluate((z) => {
    const deck = window.__travelMap.deck;
    const [x, y] = deck.getViewports()[0].project([15.3, 49.8, z]);
    const r = deck.getCanvas().getBoundingClientRect();
    return { x: x + r.left, y: y + r.top };
  }, ELEVATION.base);
  await page.touchscreen.tap(cz.x, cz.y);
  await expect.poll(() => page.evaluate(() => window.__travelState.selected)).toBe('CZE');
});

test('抽屜收合時也有 ✕ 關閉鈕，按了回到開啟畫面；不會和其他按鈕或標題疊在一起', async ({ page }) => {
  await page.goto('./');
  await waitForMap(page);
  const closeX = page.getByRole('button', { name: '關閉這個目的地，回到開啟畫面' });
  // 沒選目的地時不出現
  await expect(closeX).toBeHidden();

  await page.evaluate(() => window.__travelState.select('CZE'));
  await expect(closeX).toBeVisible();
  await expect(page.locator('.panel-toggle')).toHaveText('展開');

  // 不和「展開」按鈕、目的地標題、英文城市名疊在一起
  const hit = (p, q) => p.x < q.x + q.width && q.x < p.x + p.width && p.y < q.y + q.height && q.y < p.y + p.height;
  const x = await closeX.boundingBox();
  for (const sel of ['.panel-toggle', '#panel h1', '#panel .eyebrow']) {
    const b = await page.locator(sel).boundingBox();
    // 標題文字實際寬度（不是整行），用 Range 量
    const box =
      sel === '.panel-toggle'
        ? b
        : await page.locator(sel).evaluate((el) => {
            const r = document.createRange();
            r.selectNodeContents(el);
            const rr = r.getBoundingClientRect();
            return { x: rr.x, y: rr.y, width: rr.width, height: rr.height };
          });
    expect(hit(x, box), `✕ 不應該壓到 ${sel}`).toBe(false);
  }
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'tests/screenshots/m6-mobile-close-x.png' });

  await closeX.click();
  expect(await page.evaluate(() => window.__travelState.selected)).toBeNull();
  expect(await page.evaluate(() => location.hash)).toBe('');
  await expect(closeX).toBeHidden();

  // 抽屜展開時也一樣按得到
  await page.evaluate(() => window.__travelState.select('GBR'));
  await page.getByRole('button', { name: '展開' }).click();
  await closeX.click();
  expect(await page.evaluate(() => window.__travelState.selected)).toBeNull();
});

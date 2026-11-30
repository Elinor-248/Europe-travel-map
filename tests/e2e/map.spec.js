// 畫面與互動檢核（CLAUDE.md 第 9 節第三關）
import { test, expect } from '@playwright/test';
import { COLORS, DERIVED, ELEVATION, hexToRgb } from '../../src/style.js';

// 等地圖畫好：deck.gl 載入完成、圖層都準備好
async function waitForMap(page) {
  await page.waitForFunction(() => window.__travelMap?.deck?.isInitialized && window.__travelMap.deck.layerManager?.layers?.length > 0);
  await page.waitForFunction(() => window.__travelMap.deck.layerManager.layers.every((l) => l.isLoaded));
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(800);
}

// 把經緯度（含高度）換算成畫面上的位置
async function project(page, lon, lat, z = 0) {
  return page.evaluate(
    ([lon, lat, z]) => {
      const deck = window.__travelMap.deck;
      const vp = deck.getViewports()[0];
      const [x, y] = vp.project([lon, lat, z]);
      const r = deck.getCanvas().getBoundingClientRect();
      return { x: x + r.left, y: y + r.top, inside: x >= 0 && y >= 0 && x <= r.width && y <= r.height };
    },
    [lon, lat, z],
  );
}

// 讀畫面上某一點的顏色
async function pixelAt(page, x, y) {
  const shot = await page.screenshot({ clip: { x: Math.round(x), y: Math.round(y), width: 1, height: 1 } });
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = c.height = 1;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0);
    return Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3));
  }, shot.toString('base64'));
}

function expectColor(actual, hex, label) {
  const want = hexToRgb(hex);
  const diff = Math.max(...actual.map((v, i) => Math.abs(v - want[i])));
  expect(diff, `${label}：畫面上是 rgb(${actual})，應該接近 ${hex}`).toBeLessThanOrEqual(6);
}

test('開啟時：整個歐洲在畫面內、德國是起點色、目的地稍亮、沒有錯誤', async ({ page }, info) => {
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto('./');
  await waitForMap(page);
  await page.screenshot({ path: `tests/screenshots/m2-${info.project.name}-open.png` });

  // 桌機：歐洲四個角落都在畫面內；手機：漢堡和所有目的地城市都在畫面內
  const trips = await page.evaluate(() => fetch('data/trips.json').then((r) => r.json()));
  const cities = Object.fromEntries([
    ['漢堡', [trips.meta.originCity.lon, trips.meta.originCity.lat]],
    ...Object.values(trips.destinations).map((d) => [d.city.zh, [d.city.lon, d.city.lat]]),
  ]);
  const corners =
    info.project.name === 'mobile'
      ? cities
      : {
          ...cities,
          冰島西端: [-24, 65],
          葡萄牙南端: [-8.9, 37],
          挪威北角: [25.8, 71.1],
          賽普勒斯: [33.5, 35],
          莫斯科: [37.6, 55.7],
        };
  for (const [name, [lon, lat]] of Object.entries(corners)) {
    const p = await project(page, lon, lat, ELEVATION.base);
    expect(p.inside, `${name}應該在畫面內`).toBe(true);
  }

  // 德國中心是起點色，法國中心是一般國家色，北大西洋是海面色
  const de = await project(page, 10.4, 51.0, ELEVATION.base);
  expectColor(await pixelAt(page, de.x, de.y), COLORS.originTop, '德國頂面');
  const es = await project(page, -3.5, 40, ELEVATION.base);
  expectColor(await pixelAt(page, es.x, es.y), COLORS.countryTop, '西班牙頂面（沒有行程）');
  const fr = await project(page, 2.5, 46.8, ELEVATION.base);
  expectColor(await pixelAt(page, fr.x, fr.y), DERIVED.tripTop, '法國頂面（有行程，稍亮一階）');
  const sea = await project(page, 3.5, 56, 0); // 北海
  expectColor(await pixelAt(page, sea.x, sea.y), COLORS.sea, '海面（北海）');

  // 仰角約 45°
  const view = await page.evaluate(() => window.__travelMap.deck.getViewports()[0]);
  expect(view.pitch).toBeGreaterThanOrEqual(40);
  expect(view.pitch).toBeLessThanOrEqual(50);

  // 中文字型有載入（不是方塊字）
  const fontOk = await page.evaluate(() => document.fonts.check('700 28px "Noto Serif TC"', '漢堡出發旅遊地圖'));
  expect(fontOk, 'Noto Serif TC 應該已載入').toBe(true);

  expect(errors, `console 不應有錯誤：\n${errors.join('\n')}`).toEqual([]);
});

test('地圖可以拖曳、縮放、旋轉', async ({ page }, info) => {
  test.skip(info.project.name === 'mobile', '手機的觸控手勢在 mobile.spec.js 檢查');
  await page.goto('./');
  await waitForMap(page);
  const vs = () => page.evaluate(() => {
    const v = window.__travelMap.deck.getViewports()[0];
    return { lon: v.longitude, lat: v.latitude, zoom: v.zoom, bearing: v.bearing };
  });
  const box = await page.locator('#map canvas').boundingBox();
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;

  const v0 = await vs();
  // 拖曳
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx - 150, cy - 60, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(400);
  const v1 = await vs();
  expect(Math.abs(v1.lon - v0.lon) + Math.abs(v1.lat - v0.lat), '拖曳後中心點要移動').toBeGreaterThan(0.5);

  // 縮放（滾輪）
  await page.mouse.move(cx, cy);
  await page.mouse.wheel(0, -400);
  await page.waitForTimeout(600);
  const v2 = await vs();
  expect(v2.zoom, '滾輪往上要放大').toBeGreaterThan(v1.zoom);

  // 旋轉（右鍵拖曳）
  await page.mouse.move(cx, cy);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(cx + 200, cy, { steps: 10 });
  await page.mouse.up({ button: 'right' });
  await page.waitForTimeout(400);
  const v3 = await vs();
  expect(Math.abs(v3.bearing - v2.bearing), '右鍵拖曳要旋轉').toBeGreaterThan(5);
});

test('面板可以收合再展開', async ({ page }, info) => {
  test.skip(info.project.name === 'mobile', '手機的抽屜開關在 mobile.spec.js 檢查');
  await page.goto('./');
  await waitForMap(page);
  const btn = page.getByRole('button', { name: '收合' });
  await btn.click();
  await expect(page.locator('#panel-body')).toBeHidden();
  await page.getByRole('button', { name: '展開' }).click();
  await expect(page.locator('#panel-body')).toBeVisible();
});

// 里程碑 3：點選國家、升高、淡化、網址 hash（CLAUDE.md 第 9 節第三關）
import { test, expect } from '@playwright/test';
import { COLORS, DERIVED, ELEVATION, CAMERA, hexToRgb } from '../../src/style.js';

const RAISED = ELEVATION.base * ELEVATION.selectedMultiplier;
const SETTLE = CAMERA.flyMs + ELEVATION.transitionMs + 500; // 鏡頭飛完、板塊升完

async function waitForMap(page) {
  await page.waitForFunction(() => window.__travelMap?.deck?.isInitialized && window.__travelMap.deck.layerManager?.layers?.length > 0);
  await page.waitForFunction(() => window.__travelMap.deck.layerManager.layers.every((l) => l.isLoaded));
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(800);
}

async function project(page, lon, lat, z = 0) {
  return page.evaluate(
    ([lon, lat, z]) => {
      const deck = window.__travelMap.deck;
      const [x, y] = deck.getViewports()[0].project([lon, lat, z]);
      const r = deck.getCanvas().getBoundingClientRect();
      return { x: x + r.left, y: y + r.top };
    },
    [lon, lat, z],
  );
}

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

function expectRgb(actual, want, label) {
  const diff = Math.max(...actual.map((v, i) => Math.abs(v - want[i])));
  expect(diff, `${label}：畫面上是 rgb(${actual})，應該接近 rgb(${want})`).toBeLessThanOrEqual(6);
}
const fade = (hex) => {
  const sea = hexToRgb(COLORS.sea);
  return hexToRgb(hex).map((v, i) => Math.round(v + (sea[i] - v) * DERIVED.fadeToSea));
};

// 從候選點裡找一個「在畫面內、而且那個像素真的看得到該國家（沒被擋住）」的點
async function visiblePoint(page, candidates) {
  for (const [iso3, lon, lat] of candidates) {
    const p = await project(page, lon, lat, ELEVATION.base);
    const seen = await page.evaluate(([x, y]) => {
      const deck = window.__travelMap.deck;
      const r = deck.getCanvas().getBoundingClientRect();
      if (x < r.left + 2 || y < r.top + 2 || x > r.right - 2 || y > r.bottom - 2) return null;
      return deck.pickObject({ x: x - r.left, y: y - r.top })?.object?.properties?.iso3 ?? null;
    }, [p.x, p.y]);
    if (seen === iso3) return { ...p, iso3 };
  }
  throw new Error(`候選點都看不到：${candidates.map((c) => c[0]).join(', ')}`);
}

// 點地圖上的某個經緯度（板塊頂面）
async function clickAt(page, lon, lat, z = ELEVATION.base) {
  const p = await project(page, lon, lat, z);
  await page.mouse.click(p.x, p.y);
}

const selected = (page) => page.evaluate(() => window.__travelState.selected);
const hash = (page) => page.evaluate(() => location.hash);

test('點捷克：升高變紅、德國維持青綠、其他國家淡化、網址更新、面板顯示', async ({ page }, info) => {
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto('./');
  await waitForMap(page);
  await clickAt(page, 15.3, 49.8);
  // deck.gl 要等約 0.3 秒確認不是「雙擊」才算單擊，所以用 poll 等它
  await expect.poll(() => selected(page)).toBe('CZE');
  expect(await hash(page)).toBe('#country=CZE');
  await expect(page.locator('#panel h1')).toHaveText('捷克・布拉格');

  await page.waitForTimeout(SETTLE);
  // 把滑鼠移到面板上，免得提示框擋住
  const panelBox = await page.locator('#panel').boundingBox();
  await page.mouse.move(panelBox.x + 10, panelBox.y + panelBox.height - 10);
  await page.screenshot({ path: `tests/screenshots/m3-${info.project.name}-select-cze.png` });

  // 捷克頂面在「升高後」的高度是紅色 → 確實升起來了
  // （挑一個沒有被城市名稱等 HTML 蓋住的點）
  let cz = null;
  for (const [lon, lat] of [[15.3, 49.8], [16.8, 49.6], [13.6, 49.6], [15.2, 50.4]]) {
    const p = await project(page, lon, lat, RAISED);
    // 名稱框設了滑鼠穿透，elementFromPoint 看不到它們，所以直接比對位置
    const onCanvas = await page.evaluate(([x, y]) => {
      const covers = [...document.querySelectorAll('.city-label, .map-legend, .map-tooltip')].some((el) => {
        if (el.hidden || getComputedStyle(el).visibility === 'hidden') return false;
        const r = el.getBoundingClientRect();
        return x >= r.left - 3 && x <= r.right + 3 && y >= r.top - 3 && y <= r.bottom + 3;
      });
      return !covers && document.elementFromPoint(x, y)?.tagName === 'CANVAS';
    }, [p.x, p.y]);
    if (onCanvas) {
      cz = p;
      break;
    }
  }
  expect(cz, '捷克頂面應該有沒被蓋住的地方').not.toBeNull();
  expectRgb(await pixelAt(page, cz.x, cz.y), hexToRgb(COLORS.selectedTop), '捷克頂面（升高後）');
  // 德國維持起點色
  const de = await visiblePoint(page, [['DEU', 9.5, 51.5], ['DEU', 10.5, 52.5], ['DEU', 11.5, 50.5]]);
  expectRgb(await pixelAt(page, de.x, de.y), hexToRgb(COLORS.originTop), '德國頂面');
  // 沒有行程的國家淡化（從幾個候選點挑一個畫面上看得到、沒被捷克擋住的）
  const plain = await visiblePoint(page, [
    ['POL', 18, 53.6], ['POL', 21, 51], ['SVK', 19.3, 48.7], ['CHE', 8.2, 46.8], ['BEL', 4.6, 50.6], ['POL', 16.5, 52.4],
  ]);
  expectRgb(await pixelAt(page, plain.x, plain.y), fade(COLORS.countryTop), `${plain.iso3} 頂面（淡化）`);
  // 有行程但沒選的國家也淡化
  const trip = await visiblePoint(page, [['AUT', 11.5, 47.2], ['AUT', 14.5, 47.6], ['DNK', 9.2, 56], ['NLD', 5.8, 52.4]]);
  expectRgb(await pixelAt(page, trip.x, trip.y), fade(DERIVED.tripTop), `${trip.iso3} 頂面（淡化）`);

  // 高度數值：捷克是一般國家的 3 倍
  const elev = await page.evaluate(() => {
    const layer = window.__travelMap.deck.layerManager.layers.find((l) => l.id === 'countries');
    const get = layer.props.getElevation;
    const f = (iso) => layer.props.data.features.find((x) => x.properties.iso3 === iso);
    return { cze: get(f('CZE')), pol: get(f('POL')), deu: get(f('DEU')) };
  });
  expect(elev.cze / elev.pol).toBe(ELEVATION.selectedMultiplier);
  expect(elev.deu).toBe(elev.pol);

  expect(errors, `console 不應有錯誤：\n${errors.join('\n')}`).toEqual([]);
});

test('點沒有行程的國家（波蘭）不會選取', async ({ page }) => {
  await page.goto('./');
  await waitForMap(page);
  await clickAt(page, 19.4, 52.1);
  await page.waitForTimeout(800); // 等單擊確認的時間過去
  expect(await selected(page)).toBeNull();
  expect(await hash(page)).toBe('');
});

test('點海面、按關閉、按 Esc 都會取消選取並回到開啟視角', async ({ page }, info) => {
  await page.goto('./');
  await waitForMap(page);
  const zoom0 = await page.evaluate(() => window.__travelMap.deck.getViewports()[0].zoom);

  // 點海面
  await clickAt(page, 15.3, 49.8);
  await expect.poll(() => selected(page)).toBe('CZE');
  await page.waitForTimeout(SETTLE);
  const sea = await project(page, 5, 55.5, 0); // 北海
  await page.mouse.click(sea.x, sea.y);
  await expect.poll(() => selected(page)).toBeNull();
  expect(await hash(page)).toBe('');
  await page.waitForTimeout(SETTLE);
  const zoom1 = await page.evaluate(() => window.__travelMap.deck.getViewports()[0].zoom);
  expect(Math.abs(zoom1 - zoom0), '要回到開啟視角').toBeLessThan(0.05);

  // 按關閉（手機的抽屜收合時只露出目的地和總費用，要先展開才看得到「關閉」）
  await page.evaluate(() => window.__travelState.select('AUT'));
  if (info.project.name === 'mobile') await page.getByRole('button', { name: '展開' }).click();
  await page.getByRole('button', { name: '關閉', exact: true }).click();
  expect(await selected(page)).toBeNull();

  // 按 Esc
  test.skip(info.project.name === 'mobile', '手機沒有實體鍵盤');
  await page.evaluate(() => window.__travelState.select('HUN'));
  await page.keyboard.press('Escape');
  expect(await selected(page)).toBeNull();
});

test('打開 #country=CZE 會直接選好捷克；不存在的代碼不會壞', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto('./#country=CZE');
  await waitForMap(page);
  expect(await selected(page)).toBe('CZE');
  await expect(page.locator('#panel h1')).toHaveText('捷克・布拉格');

  await page.goto('./#country=XYZ');
  await page.reload();
  await waitForMap(page);
  expect(await selected(page)).toBeNull();
  expect(await hash(page)).toBe('');
  await expect(page.locator('#panel h1')).toHaveText('漢堡出發旅遊地圖');
  expect(errors).toEqual([]);
});

test('滑鼠移到有行程的國家會顯示國名，沒有行程的不會', async ({ page }, info) => {
  test.skip(info.project.name === 'mobile', '手機沒有滑鼠停留');
  await page.goto('./');
  await waitForMap(page);
  const tip = page.locator('.map-tooltip');

  const cz = await project(page, 15.3, 49.8, ELEVATION.base);
  await page.mouse.move(cz.x, cz.y);
  await expect(tip).toBeVisible();
  await expect(tip).toHaveText('捷克');
  await page.screenshot({ path: 'tests/screenshots/m3-desktop-hover-cze.png' });

  const pl = await project(page, 19.4, 52.1, ELEVATION.base);
  await page.mouse.move(pl.x, pl.y);
  await expect(tip).toBeHidden();
});

test('每個目的地選了之後，漢堡、目的地城市和升起的整個國家都在畫面內', async ({ page }, info) => {
  await page.goto('./');
  await waitForMap(page);
  const trips = await page.evaluate(() => fetch('data/trips.json').then((r) => r.json()));
  const geo = await page.evaluate(() => fetch('data/europe.geojson').then((r) => r.json()));
  // 國家主體（最大那塊）的最北點和東西兩端
  const northCorners = (code) => {
    const f = geo.features.find((x) => x.properties.iso3 === code);
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    const ring = polys.map((p) => p[0]).sort((a, b) => b.length - a.length)[0];
    const top = ring.reduce((a, b) => (b[1] > a[1] ? b : a));
    const west = ring.reduce((a, b) => (b[0] < a[0] ? b : a));
    const east = ring.reduce((a, b) => (b[0] > a[0] ? b : a));
    return [['最北點', ...top], ['最西點', ...west], ['最東點', ...east]];
  };
  const o = trips.meta.originCity;
  for (const [code, d] of Object.entries(trips.destinations)) {
    await page.evaluate((c) => window.__travelState.select(c), code);
    await page.waitForTimeout(SETTLE);
    for (const [name, lon, lat, z] of [
      ['漢堡', o.lon, o.lat, ELEVATION.base],
      [d.city.zh, d.city.lon, d.city.lat, RAISED],
      ...northCorners(code).map(([n, lon, lat]) => [`${d.countryZh}${n}（升高後的頂面）`, lon, lat, RAISED]),
    ]) {
      const inside = await page.evaluate(([lon, lat, z]) => {
        const deck = window.__travelMap.deck;
        const [x, y] = deck.getViewports()[0].project([lon, lat, z]);
        const r = deck.getCanvas().getBoundingClientRect();
        return x > 0 && y > 0 && x < r.width && y < r.height;
      }, [lon, lat, z]);
      expect(inside, `選 ${code} 時，${name}應該在畫面內`).toBe(true);
    }
    if (info.project.name === 'desktop') {
      await page.screenshot({ path: `tests/screenshots/m3-desktop-fly-${code}.png` });
    }
  }
});

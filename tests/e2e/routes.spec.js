// 里程碑 4：路線、交通方式、圖示、圖例、城市名稱（CLAUDE.md 第 9 節第三關）
import { test, expect } from '@playwright/test';
import { COLORS, ROUTE, hexToRgb } from '../../src/style.js';

async function waitForMap(page) {
  await page.waitForFunction(() => window.__travelMap?.deck?.isInitialized && window.__travelMap.deck.layerManager?.layers?.length > 0);
  await page.waitForFunction(() => window.__travelMap.deck.layerManager.layers.every((l) => l.isLoaded));
  await page.evaluate(() => document.fonts.ready);
}

// 選國家並等路線畫完、鏡頭停下來
async function selectAndWait(page, code) {
  await page.evaluate((c) => window.__travelState.select(c), code);
  await page.waitForFunction(() => window.__travelMap.routeInfo().progress >= 1);
  await page.waitForFunction(() => window.__travelMap.deck.layerManager.layers.every((l) => l.isLoaded));
  await page.waitForTimeout(700);
}

// 擷取以 (x, y) 為中心、邊長 size 的方塊，算出深藍色和面板奶油色各佔多少比例
async function colorMix(page, x, y, size) {
  const half = Math.floor(size / 2);
  return colorMixRect(page, x - half, y - half, size, size);
}
// 同上，但擷取任意長方形（左上角 x, y，寬 w，高 h）
async function colorMixRect(page, x, y, w, h) {
  const shot = await page.screenshot({ clip: { x: Math.round(x), y: Math.round(y), width: w, height: h } });
  return page.evaluate(
    async ([b64, ink, panel]) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0);
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      const close = (i, rgb) => Math.max(Math.abs(d[i] - rgb[0]), Math.abs(d[i + 1] - rgb[1]), Math.abs(d[i + 2] - rgb[2])) <= 30;
      let a = 0;
      let b = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (close(i, ink)) a++;
        if (close(i, panel)) b++;
      }
      const n = d.length / 4;
      return { ink: a / n, panel: b / n };
    },
    [shot.toString('base64'), hexToRgb(COLORS.ink), hexToRgb(COLORS.panel)],
  );
}

// 讀出路線圖層的設定（線型）
const layerInfo = (page) =>
  page.evaluate(() => {
    const layers = window.__travelMap.deck.layerManager.getLayers();
    const get = (id) => layers.find((l) => l.id === id);
    const info = (id) => {
      const l = get(id);
      return {
        count: l?.props.data?.length ?? 0,
        arc: l?.constructor.layerName === 'DashedGrowArcLayer',
        dashes: l?.props.dashes,
        dashRatio: l?.props.dashRatio,
        height: l?.props.data?.[0]?.height,
      };
    };
    return { flight: info('route-flight'), train: info('route-train'), bus: info('route-bus'), icons: info('route-icons') };
  });

const EXAMPLES = [
  { code: 'CZE', mode: 'bus', city: '布拉格' },
  { code: 'AUT', mode: 'flight', city: '維也納' },
  { code: 'SWE', mode: 'train', city: '斯德哥爾摩' },
];

for (const { code, mode, city } of EXAMPLES) {
  test(`${mode}（${code}）：線型、圖示、城市名稱正確，路線從漢堡畫到${city}`, async ({ page }, info) => {
    const errors = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(e.message));

    await page.goto('./');
    await waitForMap(page);
    await selectAndWait(page, code);

    // 只有一條線（去回程交通方式相同），交通方式正確
    const route = await page.evaluate(() => window.__travelMap.routeInfo());
    expect(route.lines).toHaveLength(1);
    expect(route.lines[0].mode).toBe(mode);
    expect(route.lines[0].dirs).toEqual(['out', 'back']);

    // 起點是漢堡、終點是目的地城市
    const trips = await page.evaluate(() => fetch('data/trips.json').then((r) => r.json()));
    const o = trips.meta.originCity;
    const c = trips.destinations[code].city;
    expect(route.lines[0].from[0]).toBeCloseTo(o.lon, 2);
    expect(route.lines[0].from[1]).toBeCloseTo(o.lat, 2);
    expect(route.lines[0].to[0]).toBeCloseTo(c.lon, 2);
    expect(route.lines[0].to[1]).toBeCloseTo(c.lat, 2);

    // 線型：三種都是弧線；flight＝虛線（拱最高）、train＝實線、bus＝點線（短線段、間隔大）
    const L = await layerInfo(page);
    expect(L[mode].count).toBe(1);
    expect(L[mode].arc, `${mode} 應該是弧線`).toBe(true);
    for (const m of ['flight', 'train', 'bus'].filter((x) => x !== mode)) expect(L[m].count).toBe(0);
    expect(L[mode].dashRatio).toBe(ROUTE.styles[mode].dashRatio);
    expect(L[mode].height).toBe(ROUTE.styles[mode].arcHeight);
    if (mode === 'flight') expect(L.flight.dashes).toBeGreaterThan(0);
    if (mode === 'train') expect(L.train.dashes).toBe(0);
    if (mode === 'bus') {
      expect(L.bus.dashes).toBeGreaterThan(0);
      expect(L.bus.dashRatio).toBeLessThan(ROUTE.styles.flight.dashRatio); // 點比飛機的虛線短
    }

    // 路線中點有圖示：在畫面上那個位置看得到圖示的深藍或奶油色
    expect(L.icons.count).toBe(1);
    const iconPx = await page.evaluate(() => {
      const deck = window.__travelMap.deck;
      const [x, y] = deck.getViewports()[0].project(window.__travelMap.routeInfo().lines[0].iconAt);
      const r = deck.getCanvas().getBoundingClientRect();
      return { x: x + r.left, y: y + r.top };
    });
    // 擷取整個圖示範圍：裡面要同時有深藍（圖案與外框）和奶油色（圓底）
    const mix = await colorMix(page, iconPx.x, iconPx.y, ROUTE.iconPx);
    expect(mix.ink, `圖示範圍內深藍色比例 ${mix.ink}`).toBeGreaterThan(0.1);
    expect(mix.panel, `圖示範圍內奶油色比例 ${mix.panel}`).toBeGreaterThan(0.1);

    // 城市名稱：漢堡和目的地都看得到，而且不重疊
    const origin = page.locator('.city-label--origin');
    const dest = page.locator('.city-label:not(.city-label--origin)');
    await expect(origin).toHaveText('漢堡');
    await expect(dest).toHaveText(city);
    await expect(origin).toBeVisible();
    await expect(dest).toBeVisible();
    const a = await origin.boundingBox();
    const b = await dest.boundingBox();
    const overlap = a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
    expect(overlap, '漢堡和目的地名稱不應該疊在一起').toBe(false);

    await page.mouse.move(5, 5);
    await page.screenshot({ path: `tests/screenshots/m4-${info.project.name}-${mode}-${code}.png` });
    expect(errors, `console 不應有錯誤：\n${errors.join('\n')}`).toEqual([]);
  });
}

test('圖例在地圖角落，三種交通方式都有，並註明示意路線', async ({ page }) => {
  await page.goto('./');
  await waitForMap(page);
  const legend = page.locator('.map-legend');
  await expect(legend).toBeVisible();
  await expect(legend.locator('li')).toHaveText(['飛機', '火車', '巴士']);
  await expect(legend).toContainText('示意路線');
  // 圖例完整在地圖範圍內，沒有被切掉
  const box = await legend.boundingBox();
  const map = await page.locator('#map').boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(map.x);
  expect(box.y + box.height).toBeLessThanOrEqual(map.y + map.height);
});

test('取消選取後路線和目的地名稱消失', async ({ page }) => {
  await page.goto('./#country=CZE');
  await waitForMap(page);
  await page.waitForFunction(() => window.__travelMap.routeInfo().progress >= 1);
  await page.evaluate(() => window.__travelState.clear());
  const route = await page.evaluate(() => window.__travelMap.routeInfo());
  expect(route.lines).toEqual([]);
  await expect(page.locator('.city-label:not(.city-label--origin)')).toBeHidden();
  await expect(page.locator('.city-label--origin')).toBeVisible();
});

test('每個目的地：路線畫完，城市名稱都在地圖內、互不重疊、不壓到圖示', async ({ page }) => {
  await page.goto('./');
  await waitForMap(page);
  const trips = await page.evaluate(() => fetch('data/trips.json').then((r) => r.json()));
  const map = await page.locator('#map').boundingBox();
  for (const code of Object.keys(trips.destinations)) {
    await selectAndWait(page, code);
    const a = await page.locator('.city-label--origin').boundingBox();
    const b = await page.locator('.city-label:not(.city-label--origin)').boundingBox();
    for (const [name, r] of [
      ['漢堡', a],
      [trips.destinations[code].city.zh, b],
    ]) {
      expect(r, `${code}：${name} 應該看得到`).not.toBeNull();
      expect(r.x >= map.x && r.y >= map.y && r.x + r.width <= map.x + map.width && r.y + r.height <= map.y + map.height, `${code}：${name} 應該完整在地圖內`).toBe(true);
    }
    const hit = (p, q) => p.x < q.x + q.width && q.x < p.x + p.width && p.y < q.y + q.height && q.y < p.y + p.height;
    expect(hit(a, b), `${code}：漢堡和目的地名稱不應該疊在一起`).toBe(false);
    const legendBox = await page.locator('.map-legend').boundingBox();
    expect(hit(a, legendBox), `${code}：漢堡的名稱不應該被圖例蓋住`).toBe(false);
    expect(hit(b, legendBox), `${code}：目的地名稱不應該被圖例蓋住`).toBe(false);
    // 名稱也不能壓到路線中點的交通圖示
    const icon = await page.evaluate((size) => {
      const deck = window.__travelMap.deck;
      const [x, y] = deck.getViewports()[0].project(window.__travelMap.routeInfo().lines[0].iconAt);
      const r = deck.getCanvas().getBoundingClientRect();
      return { x: x + r.left - size / 2, y: y + r.top - size / 2, width: size, height: size };
    }, ROUTE.iconPx);
    expect(hit(a, icon), `${code}：漢堡的名稱不應該壓到交通圖示`).toBe(false);
    expect(hit(b, icon), `${code}：${trips.destinations[code].city.zh}的名稱不應該壓到交通圖示`).toBe(false);
  }
});

test('路線不會被升起的板塊擋住而斷掉；漢堡和目的地的圓點完整', async ({ page }, info) => {
  await page.goto('./');
  await waitForMap(page);
  for (const code of ['SWE', 'CZE', 'AUT']) {
    await selectAndWait(page, code);
    const geo = await page.evaluate(() => {
      const deck = window.__travelMap.deck;
      const vp = deck.getViewports()[0];
      const r = deck.getCanvas().getBoundingClientRect();
      const toScreen = (p) => {
        const [x, y] = vp.project(p);
        return { x: x + r.left, y: y + r.top };
      };
      const l = window.__travelMap.routeInfo().lines[0];
      return {
        mode: l.mode,
        path: l.path ? l.path.map(toScreen) : null,
        icon: toScreen(l.iconAt),
        dots: [toScreen(l.from), toScreen(l.cityAt)],
      };
    });
    const covers = await page.evaluate(() =>
      [...document.querySelectorAll('.city-label, .map-legend')].map((el) => {
        const b = el.getBoundingClientRect();
        return { x: b.left - 6, y: b.top - 6, w: b.width + 12, h: b.height + 12 };
      }),
    );
    const hidden = (p) =>
      Math.hypot(p.x - geo.icon.x, p.y - geo.icon.y) < ROUTE.iconPx / 2 + 6 ||
      covers.some((c) => p.x > c.x && p.x < c.x + c.w && p.y > c.y && p.y < c.y + c.h);

    // 圓點：上半部和下半部都要是深藍（陷進板塊時，下半部會被切掉）
    for (const [i, d] of geo.dots.entries()) {
      const name = i === 0 ? '漢堡' : '目的地';
      // 只看圓心正上方、正下方 5×2 的小塊（深藍核心半徑約 4 像素，框太大會量到圓外）
      const top = await colorMixRect(page, d.x - 2, d.y - 3, 5, 2);
      const bottom = await colorMixRect(page, d.x - 2, d.y + 1, 5, 2);
      expect(top.ink, `${code}：${name}圓點上半部（深藍比例 ${top.ink.toFixed(2)}）`).toBeGreaterThan(0.6);
      expect(bottom.ink, `${code}：${name}圓點下半部（深藍比例 ${bottom.ink.toFixed(2)}）`).toBeGreaterThan(0.6);
    }

    // 火車（實線弧線）：沿路每一段都看得到線，不會斷掉
    if (geo.mode === 'train') {
      const pts = geo.path;
      const missing = [];
      for (let k = 2; k < pts.length - 2; k += 3) {
        const p = pts[k];
        if (hidden(p)) continue;
        const mix = await colorMix(page, p.x, p.y, 7);
        if (mix.ink === 0) missing.push(`第 ${k} 點 (${Math.round(p.x)}, ${Math.round(p.y)})`);
      }
      expect(missing, `${code}：這些位置看不到路線（被擋住或斷掉）`).toEqual([]);
    }
    if (info.project.name === 'desktop') await page.screenshot({ path: `tests/screenshots/fix-desktop-route-${code}.png` });
  }
});

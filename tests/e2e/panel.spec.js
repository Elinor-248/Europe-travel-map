// 里程碑 5：資訊面板（CLAUDE.md 第 9 節第三關）
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { estimates, formatEur, formatTwd, rangeToTwd, tripCost } from '../../src/derive.js';

const trips = JSON.parse(fs.readFileSync('public/data/trips.json', 'utf8'));

async function waitForMap(page) {
  await page.waitForFunction(() => window.__travelMap?.deck?.isInitialized && window.__travelMap.deck.layerManager?.layers?.length > 0);
  await page.waitForFunction(() => window.__travelMap.deck.layerManager.layers.every((l) => l.isLoaded));
  await page.evaluate(() => document.fonts.ready);
}

test('面板順序：目的地與天數 → 總費用 → 去回程交通 → 景點與每日花費 → 注意事項 → 資料來源', async ({ page }, info) => {
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto('./#country=CZE');
  await waitForMap(page);
  const panel = page.locator('#panel');
  await expect(panel.locator('h1')).toHaveText('捷克・布拉格');
  await expect(panel.locator('.trip-days')).toHaveText('3 晚 4 天・從漢堡出發');
  const headings = await panel.locator('h2').allTextContents();
  expect(headings.map((h) => h.trim())).toEqual(['每人總費用', '去回程交通', '景點與每日花費', '注意事項', '資料來源與查價日期']);

  // 總費用和第二關算出來的一樣：€180–340、NT$6,500–12,200
  await expect(panel.locator('.total-eur')).toHaveText('€180–340');
  await expect(panel.locator('.total-twd')).toHaveText('約 NT$6,500–12,200');

  // 去回程交通
  await expect(panel.locator('.segment')).toHaveCount(2);
  await expect(panel.locator('#segment-out')).toContainText('去程');
  await expect(panel.locator('#segment-out')).toContainText('巴士');
  await expect(panel.locator('#segment-out')).toContainText('€20–50');
  await expect(panel.locator('#segment-out')).toContainText('FlixBus・約 9 小時');

  // 景點、注意事項
  await expect(panel.locator('.highlights li')).toHaveText(trips.destinations.CZE.highlights.map((h) => `${h}↗`));
  await expect(panel.locator('.tips')).toHaveText(trips.destinations.CZE.tips);

  // 布拉格沒有估計值
  await expect(panel.locator('.badge')).toHaveCount(0);

  // 資料來源：同一個網址只列一次，連結可以點；有查價日期
  const links = panel.locator('.sources a');
  await expect(links).toHaveCount(2); // omio（去回程同一個）＋ hostelz（每日花費）
  await expect(panel.locator('.sources li').first()).toContainText('去程交通、回程交通');
  expect(await links.first().getAttribute('href')).toBe(trips.destinations.CZE.segments[0].source);
  expect(await links.first().getAttribute('target')).toBe('_blank');
  await expect(panel).toContainText(`查價日期：${trips.meta.asOf}`);

  await page.waitForTimeout(1500);
  await page.screenshot({ path: `tests/screenshots/m5-${info.project.name}-panel-CZE.png` });
  expect(errors, `console 不應有錯誤：\n${errors.join('\n')}`).toEqual([]);
});

test('有估計值的國家看得到標記（奧地利：每日花費；瑞典：交通）', async ({ page }, info) => {
  await page.goto('./#country=AUT');
  await waitForMap(page);
  const panel = page.locator('#panel');
  await expect(panel.locator('#h-total .badge')).toHaveText('含估計值');
  await expect(panel.locator('.daily .badge')).toHaveText('估計值');
  await expect(panel.locator('.segment .badge')).toHaveCount(0);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `tests/screenshots/m5-${info.project.name}-panel-AUT.png` });

  await page.evaluate(() => window.__travelState.select('SWE'));
  await expect(panel.locator('h1')).toHaveText('瑞典・斯德哥爾摩');
  await expect(panel.locator('#h-total .badge')).toHaveText('含估計值');
  await expect(panel.locator('.segment .badge')).toHaveCount(2);
  await expect(panel.locator('#segment-out .segment-note')).toContainText('€40 為最低座位票，上限為估計');
  await expect(panel.locator('.daily .badge')).toHaveCount(0);
});

test('8 個目的地：面板上的總費用、台幣、估計值標記都和計算結果一致', async ({ page }) => {
  await page.goto('./');
  await waitForMap(page);
  const panel = page.locator('#panel');
  for (const [code, d] of Object.entries(trips.destinations)) {
    await page.evaluate((c) => window.__travelState.select(c), code);
    const cost = tripCost(d);
    await expect(panel.locator('.total-eur'), code).toHaveText(formatEur(cost.total));
    await expect(panel.locator('.total-twd'), code).toHaveText(`約 ${formatTwd(rangeToTwd(cost.total, trips.meta.twdRate))}`);
    await expect(panel.locator('#h-total .badge'), code).toHaveCount(estimates(d).any ? 1 : 0);
  }
});

test('紅色只用在 18px 以上的字；面板文字沒有被切掉', async ({ page }) => {
  await page.goto('./');
  await waitForMap(page);
  for (const code of Object.keys(trips.destinations)) {
    await page.evaluate((c) => window.__travelState.select(c), code);
    const problems = await page.evaluate(() => {
      const out = [];
      const panel = document.getElementById('panel');
      for (const el of panel.querySelectorAll('*')) {
        if (!el.childNodes.length || ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
        const cs = getComputedStyle(el);
        if (cs.color === 'rgb(200, 85, 61)' && parseFloat(cs.fontSize) < 18) out.push(`紅色小字：${el.textContent.trim()}`);
        // 橫向被切掉：內容比框寬
        if (el.scrollWidth > el.clientWidth + 1 && cs.overflowX !== 'visible') out.push(`被切掉：${el.textContent.trim().slice(0, 20)}`);
      }
      if (panel.scrollWidth > panel.clientWidth + 1) out.push('面板出現橫向捲軸');
      return out;
    });
    expect(problems, code).toEqual([]);
  }
});

test('點地圖上的路線圖示，面板（手機是抽屜）展開並捲到交通明細', async ({ page }) => {
  await page.goto('./#country=CZE');
  await waitForMap(page);
  await page.waitForFunction(() => window.__travelMap.routeInfo().progress >= 1);
  await page.waitForTimeout(800);
  // 先把面板捲到最底，確認點了之後會捲回交通那段
  await page.evaluate(() => (document.getElementById('panel').scrollTop = 99999));
  const p = await page.evaluate(() => {
    const deck = window.__travelMap.deck;
    const [x, y] = deck.getViewports()[0].project(window.__travelMap.routeInfo().lines[0].iconAt);
    const r = deck.getCanvas().getBoundingClientRect();
    return { x: x + r.left, y: y + r.top };
  });
  await page.mouse.click(p.x, p.y);
  await expect(page.locator('#segment-out')).toHaveClass(/flash/);
  await expect(page.locator('#segment-out')).toBeInViewport();
  // 點路線不會取消選取
  expect(await page.evaluate(() => window.__travelState.selected)).toBe('CZE');
});

test('桌機不顯示 ✕（用面板底部的「關閉」）', async ({ page }, info) => {
  test.skip(info.project.name === 'mobile', '只檢查桌機');
  await page.goto('./#country=CZE');
  await waitForMap(page);
  await expect(page.locator('.close-x')).toBeHidden();
  await expect(page.getByRole('button', { name: '關閉', exact: true })).toBeVisible();
});

test('景點可以點，另開分頁到 Google 地圖搜尋「景點＋城市」', async ({ page }, info) => {
  await page.goto('./#country=FRA');
  await waitForMap(page);
  const d = trips.destinations.FRA;
  if (info.project.name === 'mobile') await page.getByRole('button', { name: '展開' }).click();
  const links = page.locator('.highlights a');
  await expect(links).toHaveCount(d.highlights.length);
  for (const [i, h] of d.highlights.entries()) {
    const href = await links.nth(i).getAttribute('href');
    const url = new URL(href);
    expect(url.origin + url.pathname).toBe('https://www.google.com/maps/search/');
    expect(url.searchParams.get('api')).toBe('1');
    expect(url.searchParams.get('query')).toBe(`${h} ${d.city.zh}`);
    expect(await links.nth(i).getAttribute('target')).toBe('_blank');
    expect(await links.nth(i).getAttribute('rel')).toContain('noopener');
  }
  // 點了會開新分頁（不真的連到 Google，只確認有開）
  await page.context().route('https://www.google.com/**', (r) => r.fulfill({ status: 200, body: 'ok' }));
  const [popup] = await Promise.all([page.waitForEvent('popup'), links.first().click()]);
  expect(popup.url()).toContain('google.com/maps/search');
  await popup.close();
  await links.first().scrollIntoViewIfNeeded();
  await page.screenshot({ path: `tests/screenshots/fix-${info.project.name}-highlights-FRA.png` });
});

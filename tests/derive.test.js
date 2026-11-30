// 費用計算的測試（CLAUDE.md 第 9 節第二關）
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { estimates, formatEur, formatHours, formatTwd, rangeToTwd, sumRanges, toTwd, tripCost } from '../src/derive.js';

const trips = JSON.parse(fs.readFileSync('public/data/trips.json', 'utf8'));
const rate = trips.meta.twdRate;

describe('總費用', () => {
  it('布拉格（CZE）總費用是 €180–340', () => {
    const c = tripCost(trips.destinations.CZE);
    expect(c.transport).toEqual([40, 100]);
    expect(c.days).toBe(4);
    expect(c.stay).toEqual([140, 240]);
    expect(c.total).toEqual([180, 340]);
    expect(formatEur(c.total)).toBe('€180–340');
  });

  it('最低和最高分開加總', () => {
    expect(sumRanges([[1, 2], [10, 20], [100, 200]])).toEqual([111, 222]);
  });

  it('8 個目的地的總費用', () => {
    const totals = Object.fromEntries(Object.entries(trips.destinations).map(([k, d]) => [k, tripCost(d).total]));
    expect(totals).toEqual({
      CZE: [180, 340],
      AUT: [460, 660],
      HUN: [260, 400],
      DNK: [245, 420],
      NLD: [318, 570],
      SWE: [300, 520],
      GBR: [408, 700],
      FRA: [380, 620],
    });
  });
});

describe('台幣換算', () => {
  it('歐元 × 匯率，四捨五入到百元', () => {
    expect(toTwd(180, 36)).toBe(6500); // 6480 → 6500
    expect(toTwd(340, 36)).toBe(12200); // 12240 → 12200
    expect(toTwd(318, 36)).toBe(11400); // 11448 → 11400
    expect(toTwd(25, 36)).toBe(900); // 900 剛好
    expect(toTwd(0, 36)).toBe(0);
  });
  it('剛好在 50 的時候進位', () => {
    expect(toTwd(1, 150)).toBe(200); // 150 → 200
    expect(toTwd(1, 149)).toBe(100); // 149 → 100
  });
  it('布拉格的台幣是 NT$6,500–12,200', () => {
    expect(formatTwd(rangeToTwd(tripCost(trips.destinations.CZE).total, rate))).toBe('NT$6,500–12,200');
  });
});

describe('估計值', () => {
  it('布拉格沒有估計值', () => {
    expect(estimates(trips.destinations.CZE)).toEqual({ daily: false, segments: [], any: false });
  });
  it('dailyCostSource 是 null → 每日花費是估計值（奧地利）', () => {
    expect(estimates(trips.destinations.AUT)).toMatchObject({ daily: true, any: true });
  });
  it('交通有 note → 那一段是估計值（瑞典）', () => {
    expect(estimates(trips.destinations.SWE)).toEqual({ daily: false, segments: ['out', 'back'], any: true });
  });
  it('有估計值的國家：奧地利、瑞典、英國、法國', () => {
    const list = Object.entries(trips.destinations).filter(([, d]) => estimates(d).any).map(([k]) => k);
    expect(list.sort()).toEqual(['AUT', 'FRA', 'GBR', 'SWE']);
  });
});

describe('顯示格式', () => {
  it('金額', () => {
    expect(formatEur([1200, 1500])).toBe('€1,200–1,500');
    expect(formatEur([50, 50])).toBe('€50');
  });
  it('時數', () => {
    expect(formatHours(9)).toBe('約 9 小時');
    expect(formatHours(1.5)).toBe('約 1 小時 30 分');
    expect(formatHours(1.75)).toBe('約 1 小時 45 分');
    expect(formatHours(0.5)).toBe('約 30 分鐘');
  });
});

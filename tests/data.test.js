// 資料檢查程式與國界檔的測試
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { validateTrips } from '../scripts/validate-data.js';

const trips = JSON.parse(fs.readFileSync('public/data/trips.json', 'utf8'));
const geo = JSON.parse(fs.readFileSync('public/data/europe.geojson', 'utf8'));
const codes = new Set(geo.features.map((f) => f.properties.iso3));
const clone = () => structuredClone(trips);

describe('trips.json', () => {
  it('目前的資料完全通過檢查', () => {
    expect(validateTrips(trips, codes)).toEqual([]);
  });

  it('抓得到錯誤的交通方式', () => {
    const t = clone();
    t.destinations.CZE.segments[0].mode = 'car';
    expect(validateTrips(t, codes).join()).toMatch(/CZE\.segments\[0\].*mode/);
  });

  it('抓得到最低價大於最高價', () => {
    const t = clone();
    t.destinations.AUT.dailyCost = [200, 100];
    expect(validateTrips(t, codes).join()).toMatch(/AUT\.dailyCost/);
  });

  it('抓得到歐洲範圍外的經緯度', () => {
    const t = clone();
    t.destinations.HUN.city.lon = 120;
    expect(validateTrips(t, codes).join()).toMatch(/HUN\.city/);
  });

  it('抓得到國界檔裡沒有的國家代碼', () => {
    const t = clone();
    t.destinations.ABC = t.destinations.FRA;
    expect(validateTrips(t, codes).join()).toMatch(/ABC/);
  });
});

describe('europe.geojson', () => {
  it('檔案小於 500 KB', () => {
    expect(fs.statSync('public/data/europe.geojson').size).toBeLessThan(500 * 1024);
  });

  it('有德國和所有目的地國家', () => {
    expect(codes.has('DEU')).toBe(true);
    for (const code of Object.keys(trips.destinations)) expect(codes.has(code)).toBe(true);
  });
});

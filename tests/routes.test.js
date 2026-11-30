// 路線計算的測試
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { arcApex, distanceMeters, groundPath, inFeature, pathMidpoint, routeLines, slicePath } from '../src/routes.js';

const trips = JSON.parse(fs.readFileSync('public/data/trips.json', 'utf8'));
const geo = JSON.parse(fs.readFileSync('public/data/europe.geojson', 'utf8'));
const feature = (iso) => geo.features.find((f) => f.properties.iso3 === iso);

describe('去回程要畫幾條線', () => {
  it('去回程交通方式相同 → 只畫一條（布拉格：巴士）', () => {
    expect(routeLines(trips.destinations.CZE)).toEqual([{ mode: 'bus', dirs: ['out', 'back'], lane: 0 }]);
  });

  it('業者不同但交通方式相同 → 還是一條（布達佩斯：都是飛機）', () => {
    expect(routeLines(trips.destinations.HUN)).toHaveLength(1);
  });

  it('去回程交通方式不同 → 各畫一條，並排在兩側', () => {
    const trip = {
      segments: [
        { dir: 'out', mode: 'bus' },
        { dir: 'back', mode: 'flight' },
      ],
    };
    expect(routeLines(trip)).toEqual([
      { mode: 'bus', dirs: ['out'], lane: -0.5 },
      { mode: 'flight', dirs: ['back'], lane: 0.5 },
    ]);
  });

  it('目前 8 個目的地都是一條線', () => {
    for (const d of Object.values(trips.destinations)) expect(routeLines(d)).toHaveLength(1);
  });
});

describe('地面線', () => {
  const from = [9.99, 53.55]; // 漢堡
  const to = [14.44, 50.08]; // 布拉格
  const cze = feature('CZE');
  const heightAt = (p) => (inFeature(p, cze) ? 3 : 1);

  it('判斷點在不在國家裡', () => {
    expect(inFeature(to, cze)).toBe(true);
    expect(inFeature(from, cze)).toBe(false);
  });

  it('從漢堡開始、在布拉格結束；進入捷克後高度升高，而且只升不降', () => {
    const path = groundPath(from, to, { heightAt });
    expect(path[0]).toEqual([...from, 1]);
    expect(path.at(-1)[0]).toBeCloseTo(to[0]);
    expect(path.at(-1)[1]).toBeCloseTo(to[1]);
    expect(path.at(-1)[2]).toBe(3);
    for (let i = 1; i < path.length; i++) expect(path[i][2]).toBeGreaterThanOrEqual(path[i - 1][2]);
  });

  it('並排的線中間會往旁邊偏，但兩端仍接在城市上', () => {
    const a = groundPath(from, to, { heightAt, lane: 0 });
    const b = groundPath(from, to, { heightAt, lane: 0.5 });
    expect(b[0]).toEqual(a[0]);
    expect(b.at(-1)[0]).toBeCloseTo(a.at(-1)[0]);
    const mid = Math.floor(a.length / 2);
    expect(Math.hypot(b[mid][0] - a[mid][0], b[mid][1] - a[mid][1])).toBeGreaterThan(0.1);
  });
});

describe('路線長出來的動畫', () => {
  const path = [
    [0, 0, 0],
    [1, 0, 0],
    [2, 0, 0],
  ];
  it('0 → 只有起點；1 → 整條；0.25 → 前四分之一', () => {
    expect(slicePath(path, 0)).toEqual([[0, 0, 0]]);
    expect(slicePath(path, 1)).toEqual(path);
    expect(slicePath(path, 0.25)).toEqual([
      [0, 0, 0],
      [0.5, 0, 0],
    ]);
  });
  it('中點', () => {
    expect(pathMidpoint(path)).toEqual([1, 0, 0]);
  });
});

describe('飛機弧線', () => {
  it('漢堡到維也納約 740 公里', () => {
    expect(distanceMeters([9.99, 53.55], [16.37, 48.21]) / 1000).toBeGreaterThan(700);
    expect(distanceMeters([9.99, 53.55], [16.37, 48.21]) / 1000).toBeLessThan(780);
  });
  it('兩端一樣高時，最高點在正中間、高度是距離 × 拱起程度 ÷ 2', () => {
    const s = [10, 50, 0];
    const t = [12, 50, 0];
    const [x, y, z] = arcApex(s, t, 0.5);
    expect([x, y]).toEqual([11, 50]);
    expect(z).toBeCloseTo((distanceMeters(s, t) * 0.5) / 2, 0);
  });
});

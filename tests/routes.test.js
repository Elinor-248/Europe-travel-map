// 路線計算的測試
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { arcApex, arcPath, arcPoint, distanceMeters, routeLines } from '../src/routes.js';

const trips = JSON.parse(fs.readFileSync('public/data/trips.json', 'utf8'));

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

describe('弧線（三種交通都用）', () => {
  it('漢堡到維也納約 740 公里', () => {
    expect(distanceMeters([9.99, 53.55], [16.37, 48.21]) / 1000).toBeGreaterThan(700);
    expect(distanceMeters([9.99, 53.55], [16.37, 48.21]) / 1000).toBeLessThan(780);
  });
  it('兩端一樣高時，最高點在正中間、高度是距離 × 拱起程度 ÷ 2', () => {
    const s = [10, 50, 0];
    const t = [12, 50, 0];
    const [x, y, z] = arcApex(s, t, 0.5);
    expect(x).toBeCloseTo(11);
    expect(y).toBeCloseTo(50);
    expect(z).toBeCloseTo((distanceMeters(s, t) * 0.5) / 2, 0);
  });
  it('弧線從起點開始、在終點結束', () => {
    const s = [9.99, 53.55, 60000];
    const t = [14.44, 50.08, 180000];
    const a = arcPoint(s, t, 0.3, 0);
    const b = arcPoint(s, t, 0.3, 1);
    expect(a[0]).toBeCloseTo(s[0]);
    expect(a[1]).toBeCloseTo(s[1]);
    expect(a[2]).toBeCloseTo(s[2], 0);
    expect(b[0]).toBeCloseTo(t[0]);
    expect(b[1]).toBeCloseTo(t[1]);
    expect(b[2]).toBeCloseTo(t[2], 0);
  });
  it('弧線中點比起點高（有拱起來），而且拱起程度越大越高', () => {
    // 終點在升起的板塊上，本身就比較高，所以中點不一定比終點高
    const s = [9.99, 53.55, 60000];
    const t = [14.44, 50.08, 180000];
    const straightMid = (s[2] + t[2]) / 2; // 不拱起時，中點的高度
    const low = arcApex(s, t, 0.3);
    const high = arcApex(s, t, 0.5);
    expect(low[2]).toBeGreaterThan(straightMid);
    expect(high[2]).toBeGreaterThan(low[2]);
  });
  it('沿著弧線取點：數量正確、由起點走到終點', () => {
    const path = arcPath([10, 50, 0], [20, 50, 0], 0.3, 10);
    expect(path).toHaveLength(11);
    for (let i = 1; i < path.length; i++) expect(path[i][0]).toBeGreaterThan(path[i - 1][0]);
  });
});

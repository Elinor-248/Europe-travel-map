// 路線計算（純函式，不碰畫面，方便測試）
// - 去回程要畫幾條線
// - 弧線上任一點的位置（和 deck.gl ArcLayer 用同一條公式），用來放圖示、做測試

// 把一個目的地的交通段整理成「要畫的線」：
// 去程和回程交通方式相同 → 只畫一條；不同 → 各畫一條
// 回傳 [{ mode, dirs: ['out','back'], lane }]，lane 是並排時的位置（0 在中間，-0.5／0.5 在兩側）
export function routeLines(trip) {
  const byMode = new Map();
  for (const s of trip.segments) {
    if (!byMode.has(s.mode)) byMode.set(s.mode, []);
    const dirs = byMode.get(s.mode);
    if (!dirs.includes(s.dir)) dirs.push(s.dir);
  }
  const lines = [...byMode].map(([mode, dirs]) => ({ mode, dirs }));
  return lines.map((l, i) => ({ ...l, lane: i - (lines.length - 1) / 2 }));
}

// 兩個經緯度之間的距離（公尺）
export function distanceMeters([lon1, lat1], [lon2, lat2]) {
  const R = 6371000;
  const rad = Math.PI / 180;
  const a =
    Math.sin(((lat2 - lat1) * rad) / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

// 緯度 ↔ 麥卡托投影的 y（ArcLayer 是在投影後的平面上取中間點，所以這裡也一樣）
const rad = Math.PI / 180;
const toMercY = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * rad) / 2));
const fromMercY = (y) => (2 * Math.atan(Math.exp(y)) - Math.PI / 2) / rad;

// 弧線上第 t（0＝起點、1＝終點）的位置 [經度, 緯度, 高度(公尺)]
// source、target 是 [經度, 緯度, 高度(公尺)]，height 是 ArcLayer 的 getHeight（拱起程度）
export function arcPoint(source, target, height, t) {
  const sz = source[2] || 0;
  const tz = target[2] || 0;
  const dh = distanceMeters(source, target) * height;
  const deltaZ = tz - sz;
  let z;
  if (dh === 0) {
    z = sz + deltaZ * t;
  } else {
    const unitZ = deltaZ / dh;
    const p2 = unitZ * unitZ + 1;
    const down = deltaZ <= 0; // 終點比起點低
    const z0 = down ? tz : sz;
    const r = down ? 1 - t : t;
    z = Math.sqrt(r * (p2 - r)) * dh + z0;
  }
  const lon = source[0] + (target[0] - source[0]) * t;
  const lat = fromMercY(toMercY(source[1]) + (toMercY(target[1]) - toMercY(source[1])) * t);
  return [lon, lat, z];
}

// 弧線的中點：放交通圖示的位置（終點在升起的板塊上時，中點不一定是最高點）
export function arcApex(source, target, height) {
  return arcPoint(source, target, height, 0.5);
}

// 沿著弧線取 n＋1 個點（測試用：確認畫面上整條線都看得到）
export function arcPath(source, target, height, n = 60) {
  return Array.from({ length: n + 1 }, (_, i) => arcPoint(source, target, height, i / n));
}

// 路線計算（純函式，不碰畫面，方便測試）
// - 去回程要畫幾條線
// - 地面線（火車、巴士）沿途每一點的位置和高度
// - 飛機弧線最高點的位置（放圖示用）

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

// 點是否在多邊形裡（射線法）
function inRing([x, y], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// 點是否在某個國家（GeoJSON feature）裡；只看外框，不管湖泊之類的洞
export function inFeature(point, feature) {
  if (!feature) return false;
  const polys = feature.geometry.type === 'Polygon' ? [feature.geometry.coordinates] : feature.geometry.coordinates;
  return polys.some((p) => inRing(point, p[0]));
}

// 地面線：從起點到終點取 samples 個點，每一點的高度＝它所在板塊的頂面高度＋一點點（只升不降）
// lane 不是 0 時，整條線往側邊平移，避免兩條地面線疊在一起
export function groundPath(from, to, { samples = 80, lane = 0, laneDeg = 0.35, heightAt }) {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const len = Math.hypot(dx, dy) || 1;
  // 垂直於路線方向的單位向量，乘上「中間鼓起」的比例，兩端仍然接在城市上
  const nx = -dy / len;
  const ny = dx / len;
  const path = [];
  let maxZ = -Infinity;
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    const bulge = Math.sin(Math.PI * t) * lane * laneDeg;
    const x = from[0] + dx * t + nx * bulge;
    const y = from[1] + dy * t + ny * bulge;
    // 高度只升不降：一旦爬上目的地的高板塊，就一直維持在上面，
    // 不會因為經過海灣、島嶼而上上下下
    maxZ = Math.max(maxZ, heightAt([x, y]));
    path.push([x, y, maxZ]);
  }
  return path;
}

// 取一條路線的前 fraction（0～1）部分，做「從漢堡長出來」的動畫
export function slicePath(path, fraction) {
  if (fraction >= 1) return path;
  if (fraction <= 0 || path.length < 2) return path.slice(0, 1);
  const seg = [];
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    const d = Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
    seg.push(d);
    total += d;
  }
  let remain = total * fraction;
  const out = [path[0]];
  for (let i = 1; i < path.length; i++) {
    if (remain >= seg[i - 1]) {
      out.push(path[i]);
      remain -= seg[i - 1];
    } else {
      const r = seg[i - 1] ? remain / seg[i - 1] : 0;
      out.push(path[i - 1].map((v, k) => v + (path[i][k] - v) * r));
      break;
    }
  }
  return out;
}

// 路線中點（照長度算）
export function pathMidpoint(path) {
  const half = slicePath(path, 0.5);
  return half[half.length - 1];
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

// 飛機弧線的最高點：和 deck.gl ArcLayer 用同一條公式算出弧線中間的高度
// source、target 是 [經度, 緯度, 高度(公尺)]，height 是 ArcLayer 的 getHeight
export function arcApex(source, target, height) {
  const dist = distanceMeters(source, target);
  const sz = source[2] || 0;
  const tz = target[2] || 0;
  const dh = dist * height;
  const r = 0.5;
  let z;
  if (dh === 0) {
    z = sz + (tz - sz) * r;
  } else {
    const unitZ = (tz - sz) / dh;
    const p2 = unitZ * unitZ + 1;
    const z0 = tz - sz <= 0 ? tz : sz;
    z = Math.sqrt(r * (p2 - r)) * dh + z0;
  }
  return [(source[0] + target[0]) / 2, (source[1] + target[1]) / 2, z];
}

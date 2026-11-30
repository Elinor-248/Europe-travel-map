// 把 Natural Earth 1:50m 世界國界檔，整理成只有歐洲的 public/data/europe.geojson
//
// 用法：node scripts/build-europe-geojson.js <下載的 ne_50m_admin_0_countries.geojson>
// 下載位置：https://github.com/nvkelso/natural-earth-vector/blob/master/geojson/ne_50m_admin_0_countries.geojson
//
// 做的事情：
// 1. 只留歐洲國家（外加土耳其、賽普勒斯，讓地圖東南角不會空一塊）
// 2. 用一個「歐洲框框」把框外的部分裁掉：海外領地（法屬圭亞那等）、俄羅斯東半部、北極群島都會被切掉
//    俄羅斯另外只留到東經 40 度
// 3. 座標只留小數點後 2 位（約 1 公里），讓檔案變小；相鄰國家的共用邊界會一起變，不會出現縫隙
// 4. 刪掉裁切後剩下的小碎島

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// 歐洲框框：[最西經度, 最南緯度, 最東經度, 最北緯度]
// validate-data.js 也用同一個範圍檢查城市經緯度
export const EUROPE_BBOX = [-25, 34, 45, 72];

// 個別國家另外裁得更窄：俄羅斯只留到東經 40 度（約和烏克蘭東界齊平），免得右邊一大片
const COUNTRY_BBOX = {
  RUS: [-25, 34, 40, 72],
};

const EXTRA_COUNTRIES = ['TUR', 'CYP'];
const DECIMALS = 2;
const MIN_PART_AREA = 0.01; // 平方度；比這個小的碎島刪掉（但每個國家至少留下最大的一塊）

// 用一條邊（框的其中一邊）把多邊形裁掉一半（Sutherland–Hodgman 演算法）
function clipEdge(ring, inside, intersect) {
  const out = [];
  for (let i = 0; i < ring.length; i++) {
    const cur = ring[i];
    const prev = ring[(i + ring.length - 1) % ring.length];
    const curIn = inside(cur);
    const prevIn = inside(prev);
    if (curIn) {
      if (!prevIn) out.push(intersect(prev, cur));
      out.push(cur);
    } else if (prevIn) {
      out.push(intersect(prev, cur));
    }
  }
  return out;
}

function clipRing(ring, [minX, minY, maxX, maxY]) {
  // GeoJSON 的環最後一點和第一點相同，先拿掉
  let r = ring.slice(0, -1);
  const atX = (x) => (a, b) => [x, a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0])];
  const atY = (y) => (a, b) => [a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]), y];
  r = clipEdge(r, (p) => p[0] >= minX, atX(minX));
  if (r.length) r = clipEdge(r, (p) => p[0] <= maxX, atX(maxX));
  if (r.length) r = clipEdge(r, (p) => p[1] >= minY, atY(minY));
  if (r.length) r = clipEdge(r, (p) => p[1] <= maxY, atY(maxY));
  return r;
}

// 四捨五入座標、刪掉連續重複的點，最後把環閉合
function roundRing(ring) {
  const f = 10 ** DECIMALS;
  const out = [];
  for (const [x, y] of ring) {
    const p = [Math.round(x * f) / f, Math.round(y * f) / f];
    const last = out[out.length - 1];
    if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push(p);
  }
  if (out.length > 1 && out[0][0] === out[out.length - 1][0] && out[0][1] === out[out.length - 1][1]) out.pop();
  if (out.length < 3) return null;
  out.push(out[0]);
  return out;
}

function ringArea(ring) {
  let a = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    a += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  }
  return Math.abs(a) / 2;
}

function processFeature(f) {
  const g = f.geometry;
  const bbox = COUNTRY_BBOX[f.properties.ADM0_A3] || EUROPE_BBOX;
  const polygons = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
  const parts = [];
  for (const poly of polygons) {
    const rings = [];
    for (let i = 0; i < poly.length; i++) {
      const clipped = clipRing(poly[i], bbox);
      const r = clipped.length >= 3 ? roundRing(clipped) : null;
      if (r) rings.push(r);
      else if (i === 0) break; // 外框被裁光了，整塊不要
    }
    if (rings.length) parts.push({ rings, area: ringArea(rings[0]) });
  }
  if (!parts.length) return null;
  const biggest = Math.max(...parts.map((p) => p.area));
  const kept = parts.filter((p) => p.area >= MIN_PART_AREA || p.area === biggest).map((p) => p.rings);
  const p = f.properties;
  return {
    type: 'Feature',
    properties: {
      iso3: p.ADM0_A3, // 用 ADM0_A3，因為法國、挪威的 ISO_A3 在 Natural Earth 裡是 -99
      nameEn: p.NAME,
      nameZh: p.NAME_ZHT || p.NAME_ZH || p.NAME,
    },
    geometry: kept.length === 1 ? { type: 'Polygon', coordinates: kept[0] } : { type: 'MultiPolygon', coordinates: kept },
  };
}

function main() {
  const src = process.argv[2];
  if (!src) {
    console.error('請給 Natural Earth 檔案路徑：node scripts/build-europe-geojson.js <檔案>');
    process.exit(1);
  }
  const world = JSON.parse(fs.readFileSync(src, 'utf8'));
  const features = world.features
    .filter((f) => f.properties.CONTINENT === 'Europe' || EXTRA_COUNTRIES.includes(f.properties.ADM0_A3))
    .map(processFeature)
    .filter(Boolean)
    .sort((a, b) => a.properties.iso3.localeCompare(b.properties.iso3));

  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const outPath = path.join(root, 'public/data/europe.geojson');
  const text = JSON.stringify({ type: 'FeatureCollection', features });
  fs.writeFileSync(outPath, text);
  console.log(`寫出 ${features.length} 個國家，${(text.length / 1024).toFixed(0)} KB → ${path.relative(root, outPath)}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();

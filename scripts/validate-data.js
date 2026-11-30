// 檢查 public/data/trips.json 的格式，有問題會列出來並以失敗結束
//
// 用法：node scripts/validate-data.js
// （也可以指定檔案：node scripts/validate-data.js <trips.json> <europe.geojson>）

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EUROPE_BBOX } from './build-europe-geojson.js';

const MODES = ['flight', 'train', 'bus'];
const DIRS = ['out', 'back'];

const isStr = (v) => typeof v === 'string' && v.trim() !== '';
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isUrl = (v) => isStr(v) && /^https?:\/\/\S+$/.test(v);
const isRange = (v) => Array.isArray(v) && v.length === 2 && v.every((n) => isNum(n) && n >= 0) && v[0] <= v[1];
const inEurope = (lon, lat) =>
  isNum(lon) && isNum(lat) &&
  lon >= EUROPE_BBOX[0] && lon <= EUROPE_BBOX[2] && lat >= EUROPE_BBOX[1] && lat <= EUROPE_BBOX[3];

// 檢查行程資料，回傳錯誤訊息陣列（空陣列＝全部通過）
export function validateTrips(trips, countryCodes) {
  const errors = [];
  const err = (where, msg) => errors.push(`${where}：${msg}`);

  const m = trips?.meta;
  if (!m) {
    err('meta', '缺少 meta');
  } else {
    if (!isStr(m.origin)) err('meta.origin', '要是文字');
    if (!isNum(m.twdRate) || m.twdRate <= 0) err('meta.twdRate', '要是大於 0 的數字');
    if (!isStr(m.asOf) || !/^\d{4}-\d{2}-\d{2}$/.test(m.asOf)) err('meta.asOf', '要是 YYYY-MM-DD 格式的日期');
    if (m.currency !== 'EUR') err('meta.currency', '目前只支援 EUR');
    const o = m.originCity;
    if (!o) err('meta.originCity', '缺少起點城市');
    else {
      if (!isStr(o.zh) || !isStr(o.en)) err('meta.originCity', '要有 zh 和 en 名稱');
      if (!inEurope(o.lon, o.lat)) err('meta.originCity', `經緯度 (${o.lon}, ${o.lat}) 不在歐洲範圍內`);
      if (countryCodes && !countryCodes.has(o.country)) err('meta.originCity.country', `${o.country} 在 europe.geojson 找不到`);
    }
  }

  const dests = trips?.destinations;
  if (!dests || typeof dests !== 'object' || !Object.keys(dests).length) {
    err('destinations', '至少要有一個目的地');
    return errors;
  }

  for (const [code, d] of Object.entries(dests)) {
    const w = code;
    if (!/^[A-Z]{3}$/.test(code)) err(w, '國家代碼要是三個大寫英文字母');
    if (countryCodes && !countryCodes.has(code)) err(w, '這個國家代碼在 europe.geojson 找不到');
    if (!isStr(d.countryZh)) err(`${w}.countryZh`, '缺少中文國名');

    const c = d.city;
    if (!c) err(`${w}.city`, '缺少城市');
    else {
      if (!isStr(c.zh) || !isStr(c.en)) err(`${w}.city`, '要有 zh 和 en 名稱');
      if (!inEurope(c.lon, c.lat)) err(`${w}.city`, `經緯度 (${c.lon}, ${c.lat}) 不在歐洲範圍內`);
    }

    if (!Number.isInteger(d.nights) || d.nights < 1) err(`${w}.nights`, '要是 1 以上的整數');
    if (!isRange(d.dailyCost)) err(`${w}.dailyCost`, '要是 [最低, 最高] 兩個數字，且最低 ≤ 最高');
    if (!(d.dailyCostSource === null || isUrl(d.dailyCostSource))) err(`${w}.dailyCostSource`, '要是網址或 null');
    if (!Array.isArray(d.highlights) || !d.highlights.length || !d.highlights.every(isStr)) err(`${w}.highlights`, '要是至少一個景點的文字清單');
    if (!isStr(d.tips)) err(`${w}.tips`, '缺少注意事項');

    if (!Array.isArray(d.segments) || !d.segments.length) {
      err(`${w}.segments`, '至少要有一段交通');
      continue;
    }
    d.segments.forEach((s, i) => {
      const sw = `${w}.segments[${i}]`;
      if (!DIRS.includes(s.dir)) err(sw, `dir 只能是 ${DIRS.join('/')}，現在是 ${JSON.stringify(s.dir)}`);
      if (!MODES.includes(s.mode)) err(sw, `mode 只能是 ${MODES.join('/')}，現在是 ${JSON.stringify(s.mode)}`);
      if (!isStr(s.operator)) err(sw, '缺少 operator');
      if (!isRange(s.price)) err(sw, 'price 要是 [最低, 最高] 兩個數字，且最低 ≤ 最高');
      if (!isNum(s.hours) || s.hours <= 0) err(sw, 'hours 要是大於 0 的數字');
      if (!isUrl(s.source)) err(sw, 'source 要是網址');
      if (s.note !== undefined && !isStr(s.note)) err(sw, 'note 如果有，要是文字');
    });
    for (const dir of DIRS) {
      if (!d.segments.some((s) => s.dir === dir)) err(`${w}.segments`, `缺少 ${dir === 'out' ? '去程' : '回程'}（dir: ${dir}）`);
    }
  }
  return errors;
}

function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const tripsPath = process.argv[2] || path.join(root, 'public/data/trips.json');
  const geoPath = process.argv[3] || path.join(root, 'public/data/europe.geojson');

  let trips, geo;
  try {
    trips = JSON.parse(fs.readFileSync(tripsPath, 'utf8'));
  } catch (e) {
    console.error(`✗ 讀不到或解析不了 ${tripsPath}：${e.message}`);
    process.exit(1);
  }
  try {
    geo = JSON.parse(fs.readFileSync(geoPath, 'utf8'));
  } catch (e) {
    console.error(`✗ 讀不到或解析不了 ${geoPath}：${e.message}`);
    process.exit(1);
  }

  const codes = new Set(geo.features.map((f) => f.properties.iso3));
  const errors = validateTrips(trips, codes);
  if (errors.length) {
    console.error(`✗ trips.json 有 ${errors.length} 個問題：`);
    for (const e of errors) console.error(`  - ${e}`);
    process.exit(1);
  }
  const n = Object.keys(trips.destinations).length;
  console.log(`✓ trips.json 檢查通過：${n} 個目的地，國家代碼都在 europe.geojson 裡`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();

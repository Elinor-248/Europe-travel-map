// 進入點：載入資料、建立地圖和面板
import './styles.css';
import { createMap } from './map.js';
import { createPanel } from './panel.js';

const BASE = import.meta.env.BASE_URL;

async function loadJson(name) {
  const res = await fetch(`${BASE}data/${name}`);
  if (!res.ok) throw new Error(`讀不到 ${name}（${res.status}）`);
  return res.json();
}

async function start() {
  const [trips, geojson] = await Promise.all([loadJson('trips.json'), loadJson('europe.geojson')]);
  createPanel(document.getElementById('panel'), { trips });
  const map = createMap(document.getElementById('map'), { geojson, trips });
  // 給自動測試用：讓 Playwright 可以讀到地圖狀態
  window.__travelMap = map;
}

start().catch((err) => {
  console.error(err);
  document.getElementById('map').textContent = `地圖載入失敗：${err.message}`;
});

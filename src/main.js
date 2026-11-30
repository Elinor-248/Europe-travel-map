// 進入點：載入資料、建立選取狀態、地圖和面板
import './styles.css';
import { createMap } from './map.js';
import { createPanel } from './panel.js';
import { createState, syncWithHash } from './state.js';

const BASE = import.meta.env.BASE_URL;

async function loadJson(name) {
  const res = await fetch(`${BASE}data/${name}`);
  if (!res.ok) throw new Error(`讀不到 ${name}（${res.status}）`);
  return res.json();
}

async function start() {
  const [trips, geojson] = await Promise.all([loadJson('trips.json'), loadJson('europe.geojson')]);
  const validCodes = new Set(Object.keys(trips.destinations));

  const state = createState(validCodes);
  syncWithHash(state, validCodes);

  const panel = createPanel(document.getElementById('panel'), { trips, state });
  const map = createMap(document.getElementById('map'), {
    geojson,
    trips,
    state,
    onRouteClick: (dirs) => panel.focusSegments(dirs),
  });

  // 按 Esc 取消選取、回到開啟視角
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') state.clear();
  });

  // 給自動測試用：讓 Playwright 可以讀到地圖和選取狀態
  window.__travelMap = map;
  window.__travelState = state;
}

start().catch((err) => {
  console.error(err);
  document.getElementById('map').textContent = `地圖載入失敗：${err.message}`;
});

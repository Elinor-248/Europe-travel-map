// 進入點：載入資料、建立選取狀態、地圖和面板
import './styles.css';
import { createMap } from './map.js';
import { createPanel } from './panel.js';
import { createState, syncWithHash } from './state.js';

const BASE = import.meta.env.BASE_URL;

// 讀資料：單一檔案版（npm run build:single）會把資料直接嵌在網頁裡，
// 有嵌入就直接用；開發版和一般建置則去下載 public/data/ 裡的檔案
async function loadJson(name) {
  const embedded = document.querySelector(`script[type="application/json"][data-file="${name}"]`);
  if (embedded) return JSON.parse(embedded.textContent);
  const res = await fetch(`${BASE}data/${name}`);
  if (!res.ok) throw new Error(`讀不到 ${name}（${res.status}）`);
  return res.json();
}

function supportsWebGL2() {
  try {
    return Boolean(document.createElement('canvas').getContext('webgl2'));
  } catch {
    return false;
  }
}

async function start() {
  const [trips, geojson] = await Promise.all([loadJson('trips.json'), loadJson('europe.geojson')]);
  const validCodes = new Set(Object.keys(trips.destinations));

  const state = createState(validCodes);
  syncWithHash(state, validCodes);

  // 裝置不支援 WebGL2（deck.gl 需要）時，不畫地圖，只顯示文字版目的地清單
  const noMap = !supportsWebGL2();
  if (noMap) document.body.classList.add('no-webgl');

  const panel = createPanel(document.getElementById('panel'), { trips, state, noMap });
  const map = noMap
    ? null
    : createMap(document.getElementById('map'), {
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
  document.getElementById('map').classList.add('map-error');
});

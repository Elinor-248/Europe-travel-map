// 右側面板
// 沒選取：標題和說明
// 選了國家：由上到下 目的地與天數 → 總費用（歐元＋台幣）→ 去回程交通 → 景點與每日花費 → 注意事項 → 資料來源與查價日期
import { estimates, formatEur, formatHours, formatTwd, rangeToTwd, tripCost } from './derive.js';

const MODE_ZH = { flight: '飛機', train: '火車', bus: '巴士' };
const DIR_ZH = { out: '去程', back: '回程' };

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

// 網址只顯示網站名稱，例如 www.omio.com → omio.com
function siteName(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

// 景點的 Google 地圖搜尋連結（不需要金鑰；搜尋「景點名稱＋城市」，找得比較準）
export function mapsUrl(place, city) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${place} ${city.zh}`)}`;
}

const badge = (text = '估計值') => `<span class="badge">${esc(text)}</span>`;

// 沒選國家時：標題、說明、目的地清單（可以用鍵盤操作；不支援 WebGL 時也靠它選目的地）
function introHtml(trips, { noMap }) {
  const n = Object.keys(trips.destinations).length;
  const items = Object.entries(trips.destinations)
    .map(([code, d]) => {
      const total = formatEur(tripCost(d).total);
      return `<li><button type="button" class="dest-btn" data-code="${esc(code)}">
        <span class="dest-name">${esc(d.countryZh)}・${esc(d.city.zh)}</span>
        <span class="dest-total">${total}</span>
      </button></li>`;
    })
    .join('');
  const hint = noMap
    ? `你的裝置無法顯示 3D 地圖，請從下面的清單選擇目的地。`
    : `點地圖上的國家，或從下面的清單選擇，看從${esc(trips.meta.originCity.zh)}出發的路線與花費。`;
  return `
    <header class="trip-head">
      <p class="eyebrow">From Hamburg</p>
      <h1>漢堡出發旅遊地圖</h1>
      <p class="hint">${hint}</p>
    </header>
    <section class="block" aria-labelledby="h-dests">
      <h2 id="h-dests">${n} 個目的地</h2>
      <ul class="dest-list">${items}</ul>
    </section>
  `;
}

function tripHtml(trips, code, { noMap }) {
  const { meta } = trips;
  const d = trips.destinations[code];
  const cost = tripCost(d);
  const est = estimates(d);
  const twd = rangeToTwd(cost.total, meta.twdRate);

  const segments = d.segments
    .map(
      (s) => `
      <li class="segment" id="segment-${esc(s.dir)}" data-dir="${esc(s.dir)}" tabindex="-1">
        <div class="segment-head">
          <span class="segment-dir">${DIR_ZH[s.dir] ?? esc(s.dir)}</span>
          <span class="segment-mode">${MODE_ZH[s.mode] ?? esc(s.mode)}</span>
          <span class="segment-price">${formatEur(s.price)}</span>
        </div>
        <p class="segment-detail">${esc(s.operator)}・${formatHours(s.hours)}</p>
        ${s.note ? `<p class="segment-note">${badge()} ${esc(s.note)}</p>` : ''}
      </li>`,
    )
    .join('');

  // 資料來源：同一個網址只列一次，標出它用在哪幾項
  const sources = new Map();
  const addSource = (url, label) => {
    if (!url) return;
    if (!sources.has(url)) sources.set(url, []);
    sources.get(url).push(label);
  };
  for (const s of d.segments) addSource(s.source, `${DIR_ZH[s.dir] ?? s.dir}交通`);
  addSource(d.dailyCostSource, '每日花費');
  const sourceItems = [...sources]
    .map(
      ([url, labels]) =>
        `<li><span class="source-label">${esc(labels.join('、'))}</span><a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(siteName(url))}</a></li>`,
    )
    .join('');

  return `
    <header class="trip-head">
      <p class="eyebrow">${esc(d.city.en)}</p>
      <h1>${esc(d.countryZh)}・${esc(d.city.zh)}</h1>
      <p class="trip-days">${d.nights} 晚 ${cost.days} 天・從${esc(meta.originCity.zh)}出發</p>
    </header>

    <section class="block total" aria-labelledby="h-total">
      <h2 id="h-total">每人總費用 ${est.any ? badge('含估計值') : ''}</h2>
      <p class="total-eur">${formatEur(cost.total)}</p>
      <p class="total-twd">約 ${formatTwd(twd)}</p>
      <p class="total-formula">交通 ${formatEur(cost.transport)} ＋ 每日 ${formatEur(d.dailyCost)} × ${cost.days} 天</p>
    </section>

    <section class="block" aria-labelledby="h-transport">
      <h2 id="h-transport">去回程交通</h2>
      <ul class="segments">${segments}</ul>
    </section>

    <section class="block" aria-labelledby="h-spots">
      <h2 id="h-spots">景點與每日花費</h2>
      <ul class="highlights">${d.highlights
        .map(
          (h) =>
            `<li><a href="${esc(mapsUrl(h, d.city))}" target="_blank" rel="noopener noreferrer" aria-label="在 Google 地圖查看${esc(h)}（另開新分頁）">${esc(h)}<span class="ext" aria-hidden="true">↗</span></a></li>`,
        )
        .join('')}</ul>
      <p class="daily">每日花費 <strong>${formatEur(d.dailyCost)}</strong> ${est.daily ? badge() : ''}</p>
      ${meta.note ? `<p class="small">${esc(meta.note)}</p>` : ''}
    </section>

    <section class="block" aria-labelledby="h-tips">
      <h2 id="h-tips">注意事項</h2>
      <p class="tips">${esc(d.tips)}</p>
    </section>

    <section class="block" aria-labelledby="h-sources">
      <h2 id="h-sources">資料來源與查價日期</h2>
      <ul class="sources">${sourceItems}</ul>
      ${est.daily ? `<p class="small">${badge()} 每日花費沒有來源，是估計值。</p>` : ''}
      <p class="small">查價日期：${esc(meta.asOf)}・匯率 €1 ≈ NT$${esc(meta.twdRate)}</p>
    </section>

    <button class="close-btn" type="button">${noMap ? '回到目的地清單' : '關閉'}</button>
  `;
}

// 手機（寬度小於 768px）時，面板是底部抽屜
const mobileQuery = window.matchMedia('(max-width: 767px)');

export function createPanel(el, { trips, state, noMap = false }) {
  el.innerHTML = `
    <button class="panel-toggle" type="button" aria-expanded="true" aria-controls="panel-body">
      <span class="panel-toggle-label">收合</span>
    </button>
    <button class="close-x" type="button" aria-label="關閉這個目的地，回到開啟畫面" hidden>✕</button>
    <div class="panel-body" id="panel-body" aria-live="polite"></div>
  `;
  const body = el.querySelector('.panel-body');
  const btn = el.querySelector('.panel-toggle');
  const label = el.querySelector('.panel-toggle-label');

  // 桌機：「收合」把側邊面板縮成窄條；手機：「展開」把底部抽屜拉高，「收合」只露出目的地和總費用
  function isOpen() {
    return mobileQuery.matches
      ? document.body.classList.contains('drawer-open')
      : !document.body.classList.contains('panel-collapsed');
  }
  function setOpen(open) {
    if (mobileQuery.matches) document.body.classList.toggle('drawer-open', open);
    else document.body.classList.toggle('panel-collapsed', !open);
    btn.setAttribute('aria-expanded', String(open));
    label.textContent = open ? '收合' : '展開';
  }
  btn.addEventListener('click', () => setOpen(!isOpen()));
  // 換了桌機／手機版型時，按鈕文字跟著更新
  mobileQuery.addEventListener?.('change', () => setOpen(isOpen()));
  setOpen(isOpen());

  function render(code) {
    body.innerHTML = code ? tripHtml(trips, code, { noMap }) : introHtml(trips, { noMap });
    body.querySelector('.close-btn')?.addEventListener('click', () => state.clear());
    for (const b of body.querySelectorAll('.dest-btn')) {
      b.addEventListener('click', () => state.select(b.dataset.code));
    }
    el.scrollTop = 0;
    // 內容換了就淡入一次
    body.classList.remove('fade-in');
    void body.offsetWidth;
    body.classList.add('fade-in');
  }

  // 手機抽屜右上角的 ✕：有選目的地時才出現（抽屜收合時也按得到；桌機用底部的「關閉」）
  const closeX = el.querySelector('.close-x');
  closeX.addEventListener('click', () => state.clear());
  const updateCloseX = (code) => {
    closeX.hidden = !code || noMap;
  };
  updateCloseX(state.selected);
  state.subscribe(updateCloseX);

  render(state.selected);
  state.subscribe((code) => {
    // 用鍵盤在面板裡操作（從清單選目的地、按關閉）時，重畫後把焦點放回面板裡，
    // 選了目的地 → 移到目的地標題；回到清單 → 移到第一個目的地按鈕
    const focusWasInPanel = el.contains(document.activeElement);
    render(code);
    if (!focusWasInPanel) return;
    const target = code ? body.querySelector('h1') : body.querySelector('.dest-btn');
    if (target) {
      if (code) target.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: true });
    }
  });

  return {
    // 點地圖上的路線時：展開面板、捲到那一段交通的明細並短暫標示
    focusSegments(dirs) {
      const items = dirs.map((d) => body.querySelector(`#segment-${d}`)).filter(Boolean);
      if (!items.length) return;
      setOpen(true);
      items[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
      items[0].focus({ preventScroll: true });
      for (const it of items) {
        it.classList.remove('flash');
        void it.offsetWidth;
        it.classList.add('flash');
      }
    },
  };
}

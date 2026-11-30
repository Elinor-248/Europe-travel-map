// 右側面板
// 里程碑 3：沒選取時顯示標題和說明；選了國家顯示目的地名稱和「關閉」。
// 費用、交通、景點等完整內容在里程碑 5 加入。

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

export function createPanel(el, { trips, state }) {
  el.innerHTML = `
    <button class="panel-toggle" type="button" aria-expanded="true" aria-controls="panel-body">
      <span class="panel-toggle-label">收合</span>
    </button>
    <div class="panel-body" id="panel-body" aria-live="polite"></div>
  `;
  const body = el.querySelector('.panel-body');

  function render(code) {
    if (!code) {
      const n = Object.keys(trips.destinations).length;
      body.innerHTML = `
        <p class="eyebrow">From Hamburg</p>
        <h1>漢堡出發旅遊地圖</h1>
        <p class="hint">點地圖上的國家，看從${escapeHtml(trips.meta.originCity.zh)}出發的路線與花費。目前有 ${n} 個目的地。</p>
      `;
      return;
    }
    const d = trips.destinations[code];
    body.innerHTML = `
      <p class="eyebrow">${escapeHtml(d.city.en)}</p>
      <h1>${escapeHtml(d.countryZh)}・${escapeHtml(d.city.zh)}</h1>
      <p class="hint">${escapeHtml(trips.meta.originCity.zh)}出發，${d.nights} 晚。</p>
      <button class="close-btn" type="button">關閉</button>
    `;
    body.querySelector('.close-btn').addEventListener('click', () => state.clear());
  }

  render(state.selected);
  state.subscribe(render);

  const btn = el.querySelector('.panel-toggle');
  const label = el.querySelector('.panel-toggle-label');
  btn.addEventListener('click', () => {
    const collapsed = document.body.classList.toggle('panel-collapsed');
    btn.setAttribute('aria-expanded', String(!collapsed));
    label.textContent = collapsed ? '展開' : '收合';
  });
}

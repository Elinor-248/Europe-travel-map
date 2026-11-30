// 右側面板（里程碑 2：先放標題、說明和收合按鈕；行程內容在里程碑 5 加入）

export function createPanel(el, { trips }) {
  const n = Object.keys(trips.destinations).length;
  el.innerHTML = `
    <button class="panel-toggle" type="button" aria-expanded="true" aria-controls="panel-body">
      <span class="panel-toggle-label">收合</span>
    </button>
    <div class="panel-body" id="panel-body">
      <p class="eyebrow">From Hamburg</p>
      <h1>漢堡出發旅遊地圖</h1>
      <p class="hint">點地圖上的國家，看從${trips.meta.originCity.zh}出發的路線與花費。目前有 ${n} 個目的地。</p>
    </div>
  `;

  const btn = el.querySelector('.panel-toggle');
  const label = el.querySelector('.panel-toggle-label');
  btn.addEventListener('click', () => {
    const collapsed = document.body.classList.toggle('panel-collapsed');
    btn.setAttribute('aria-expanded', String(!collapsed));
    label.textContent = collapsed ? '展開' : '收合';
  });
}

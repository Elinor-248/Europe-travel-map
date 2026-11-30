// 選取狀態：全站只有一份「目前選了哪個國家」，並和網址 #country=CZE 同步

// 從網址 hash 讀出國家代碼；不合法或沒有行程的代碼一律回傳 null
export function parseHash(hash, validCodes) {
  const m = /(?:^#|&)country=([A-Za-z]{3})(?:&|$)/.exec(hash || '');
  if (!m) return null;
  const code = m[1].toUpperCase();
  return validCodes.has(code) ? code : null;
}

// 把國家代碼變成網址 hash；沒有選取時是空字串
export function toHash(code) {
  return code ? `#country=${code}` : '';
}

// 建立選取狀態。validCodes：可以選的國家（trips.json 裡有的）
export function createState(validCodes) {
  let selected = null;
  const listeners = new Set();

  function set(code) {
    const next = code && validCodes.has(code) ? code : null;
    if (next === selected) return;
    selected = next;
    for (const fn of listeners) fn(selected);
  }

  return {
    get selected() {
      return selected;
    },
    select: (code) => set(code),
    clear: () => set(null),
    // 訂閱變化，回傳取消訂閱的函式
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

// 讓狀態和瀏覽器網址同步：開網頁時讀網址、選取改變時寫回網址、手動改網址時也跟著變
export function syncWithHash(state, validCodes, win = window) {
  const fromUrl = () => state.select(parseHash(win.location.hash, validCodes));

  state.subscribe((code) => {
    const hash = toHash(code);
    if (win.location.hash !== hash) {
      const url = win.location.pathname + win.location.search + hash;
      win.history.replaceState(null, '', url);
    }
  });
  win.addEventListener('hashchange', () => {
    const code = parseHash(win.location.hash, validCodes);
    if (code) state.select(code);
    else state.clear();
  });

  fromUrl();
  // 網址上的代碼無效時，把它清掉，避免分享出錯誤的連結
  if (!state.selected && win.location.hash) {
    win.history.replaceState(null, '', win.location.pathname + win.location.search);
  }
}

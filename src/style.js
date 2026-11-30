// 所有色碼、高度、字體設定都放在這裡，要調整外觀改這個檔案就好
// 色碼對應 CLAUDE.md 第 7 節「D 復古旅行海報」

export const COLORS = {
  sea: '#F3E3C3', // 背景（海面）
  countryTop: '#E8D2A6', // 一般國家 頂面
  countrySide: '#CDB27F', // 一般國家 側面
  originTop: '#2A7F7A', // 德國（起點）頂面
  originSide: '#1E5E5A', // 德國（起點）側面
  selectedTop: '#C8553D', // 選中的國家 頂面
  selectedSide: '#9C3F2C', // 選中的國家 側面
  ink: '#2B3A55', // 路線、內文文字
  panel: '#FBF3E0', // 面板底色
};

export const FONTS = {
  titleEn: "'Abril Fatface', serif",
  titleZh: "'Noto Serif TC', serif",
  body: "'Noto Sans TC', sans-serif",
};

// 由上面的色碼衍生的顏色（SPEC「國家板塊」表格）
export const DERIVED = {
  tripTop: '#EFDFC1', // 有行程、未選取：一般國家頂面「稍亮一階」，暗示可以點
  fadeToSea: 0.45, // 有選取時，其他國家往海面色淡化的比例（0＝不變，1＝和海面同色）
  hoverOutline: COLORS.ink, // 滑鼠停留時的邊框顏色
  hoverOutlineWidth: 2.5,
};

// 鏡頭
export const CAMERA = {
  flyMs: 1000, // 選國家後飛過去的時間
  maxZoom: 4.8, // 飛過去時最多放大到多少（漢堡和哥本哈根很近，不限制會放太大）
  minPadLon: 3, // 飛過去時，漢堡和目的地國家外面至少再留幾度經度
  minPadLat: 2, // 同上，緯度
  raisedPadLat: 2, // 北邊再多留幾度，給升高的板塊（它在畫面上會往上長）
};

// 路線（顏色用 COLORS.ink）
export const ROUTE = {
  // 三種交通都畫成弧線，用線型分辨；飛機拱得最高
  //   arcHeight：拱起的程度（相對於距離）
  //   dashKm：虛線每一段（線＋空白）大約幾公里；0＝實線
  //   dashRatio：每一段裡「線」佔多少（其餘是空白）
  //   widthPx：線寬（像素）
  styles: {
    flight: { arcHeight: 0.5, dashKm: 40, dashRatio: 0.6, widthPx: 3 }, // 虛線
    train: { arcHeight: 0.3, dashKm: 0, dashRatio: 1, widthPx: 3 }, // 實線
    bus: { arcHeight: 0.3, dashKm: 14, dashRatio: 0.35, widthPx: 4 }, // 點線（短線段、間隔大）
  },
  arcHeightStep: 0.2, // 兩條弧線並排時，高度差多少
  lift: 3000, // 線離板塊頂面多高（公尺），避免和頂面互相閃爍
  growDelayMs: 650, // 選國家後，等板塊升起再開始畫路線
  growMs: 900, // 路線從漢堡長到目的地的時間
  iconPx: 30, // 交通圖示大小
  dotPx: 5, // 城市圓點半徑
};

// 起點國家（德國）的 ISO 三碼
export const ORIGIN_COUNTRY = 'DEU';

// 板塊高度（公尺）。地圖上 1 公尺和水平距離同比例，所以要設得很高才看得出厚度
export const ELEVATION = {
  base: 60000, // 一般國家、德國
  selectedMultiplier: 3, // 選中的國家是一般高度的幾倍（規格 3 倍，擁有者看過對照圖後決定）
  transitionMs: 600, // 升降過場時間
};

// 開啟視角
export const INITIAL_VIEW = {
  // 要完整放進畫面的範圍：[[最西, 最南], [最東, 最北]]
  // 東邊只框到莫斯科一帶，讓俄羅斯被裁切的直線落在畫面外
  bounds: [
    [-24.5, 34.5],
    [40, 71.2],
  ],
  // 手機畫面窄，改成框住漢堡和所有目的地
  boundsMobile: [
    [-11, 38],
    [27, 66],
  ],
  mobileMaxWidth: 767,
  pitch: 45, // 仰角
  bearing: -12, // 稍微旋轉，讓板塊側面看得到（往左轉，俄羅斯的裁切線才會落在畫面外）
};

// 把 '#RRGGBB' 轉成 deck.gl 要的 [R, G, B]
export function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

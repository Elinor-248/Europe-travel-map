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

// 起點國家（德國）的 ISO 三碼
export const ORIGIN_COUNTRY = 'DEU';

// 板塊高度（公尺）。地圖上 1 公尺和水平距離同比例，所以要設得很高才看得出厚度
export const ELEVATION = {
  base: 60000, // 一般國家、德國
  selectedMultiplier: 7, // 選中的國家是一般高度的幾倍（規格 6–8 倍）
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

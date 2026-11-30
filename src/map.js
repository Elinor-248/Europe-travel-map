// deck.gl 地圖：國家板塊、國界線、滑鼠停留提示、選取後的升高與鏡頭
import { Deck, MapView, WebMercatorViewport, FlyToInterpolator } from '@deck.gl/core';
import { GeoJsonLayer, PathLayer, SolidPolygonLayer } from '@deck.gl/layers';
import { CAMERA, COLORS, DERIVED, ELEVATION, INITIAL_VIEW, ORIGIN_COUNTRY, hexToRgb } from './style.js';

// deck.gl 的立體多邊形，頂面和側面只能用同一個顏色，而且會自動打光讓顏色變暗。
// 這個小改版：
// - 頂面直接用 getFillColor 的顏色、側面改用 getLineColor 的顏色
// - 不經過打光計算，畫面上的顏色才會和色碼完全一致
class SlabPolygonLayer extends SolidPolygonLayer {
  getShaders(type) {
    const shaders = super.getShaders(type);
    const colorVar = type === 'side' ? 'lineColors' : 'fillColors';
    shaders.inject = {
      ...shaders.inject,
      'vs:#main-end': `vColor = vec4(${colorVar}.rgb, ${colorVar}.a * layer.opacity);`,
    };
    return shaders;
  }
}
SlabPolygonLayer.layerName = 'SlabPolygonLayer';

// 多少範圍內的「按下→放開」算一次點擊
const CLICK = { maxMovePx: 6, maxMs: 500 };

// 升降和換色的過場動畫
const TRANSITIONS = {
  getElevation: { duration: ELEVATION.transitionMs },
  getFillColor: { duration: ELEVATION.transitionMs },
  getLineColor: { duration: ELEVATION.transitionMs },
};

// 顏色往海面色淡化
function fade(rgb) {
  const sea = hexToRgb(COLORS.sea);
  return rgb.map((v, i) => Math.round(v + (sea[i] - v) * DERIVED.fadeToSea));
}

const RGB = {
  top: hexToRgb(COLORS.countryTop),
  side: hexToRgb(COLORS.countrySide),
  tripTop: hexToRgb(DERIVED.tripTop),
  originTop: hexToRgb(COLORS.originTop),
  originSide: hexToRgb(COLORS.originSide),
  selectedTop: hexToRgb(COLORS.selectedTop),
  selectedSide: hexToRgb(COLORS.selectedSide),
  hover: hexToRgb(DERIVED.hoverOutline),
};

// 依照目前狀態決定一個國家的頂面、側面顏色和高度
export function countryLook(iso3, { selected, tripCodes }) {
  if (iso3 === selected) {
    return { top: RGB.selectedTop, side: RGB.selectedSide, elevation: ELEVATION.base * ELEVATION.selectedMultiplier };
  }
  if (iso3 === ORIGIN_COUNTRY) {
    return { top: RGB.originTop, side: RGB.originSide, elevation: ELEVATION.base };
  }
  const top = tripCodes.has(iso3) ? RGB.tripTop : RGB.top;
  return selected
    ? { top: fade(top), side: fade(RGB.side), elevation: ELEVATION.base }
    : { top, side: RGB.side, elevation: ELEVATION.base };
}

// 每個國家的外框（經緯度），畫國界線和滑鼠停留的邊框用
function buildRings(geojson) {
  const rings = [];
  for (const f of geojson.features) {
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    for (const poly of polys) for (const ring of poly) rings.push({ iso3: f.properties.iso3, ring });
  }
  return rings;
}
const at = (ring, z) => ring.map(([x, y]) => [x, y, z]);

function fitView(width, height, bounds, { maxZoom = 20 } = {}) {
  const fit = new WebMercatorViewport({ width, height }).fitBounds(bounds, {
    padding: Math.round(Math.min(width, height) * 0.04),
  });
  return {
    longitude: fit.longitude,
    // 仰角會讓靠近鏡頭的南邊被放大，所以中心往南挪一點、再拉遠一點
    latitude: fit.latitude - 1,
    zoom: Math.min(fit.zoom - 0.05, maxZoom),
    pitch: INITIAL_VIEW.pitch,
    bearing: INITIAL_VIEW.bearing,
    minZoom: 1.5,
    maxZoom: 8,
  };
}

// 算出「整個歐洲都在畫面內」的鏡頭位置
export function computeInitialViewState(width, height) {
  const isMobile = window.innerWidth <= INITIAL_VIEW.mobileMaxWidth;
  return fitView(width, height, isMobile ? INITIAL_VIEW.boundsMobile : INITIAL_VIEW.bounds);
}

// 每個國家的範圍 [[最西, 最南], [最東, 最北]]
function bboxOf(feature) {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  const polys = feature.geometry.type === 'Polygon' ? [feature.geometry.coordinates] : feature.geometry.coordinates;
  for (const poly of polys) {
    for (const [x, y] of poly[0]) {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
  }
  return [[x0, y0], [x1, y1]];
}

// 算出「漢堡＋整個目的地國家」的鏡頭位置
function computeTripViewState(width, height, origin, countryBox) {
  const [[cx0, cy0], [cx1, cy1]] = countryBox;
  const x0 = Math.min(origin.lon, cx0);
  const x1 = Math.max(origin.lon, cx1);
  const y0 = Math.min(origin.lat, cy0);
  const y1 = Math.max(origin.lat, cy1);
  const padLon = Math.max(CAMERA.minPadLon, (x1 - x0) * 0.15);
  const padLat = Math.max(CAMERA.minPadLat, (y1 - y0) * 0.15);
  // 北邊多留一段：升高的板塊在畫面上會往上長
  const bounds = [
    [x0 - padLon, y0 - padLat],
    [x1 + padLon, y1 + padLat + CAMERA.raisedPadLat],
  ];
  return fitView(width, height, bounds, { maxZoom: CAMERA.maxZoom });
}

export function createMap(container, { geojson, trips, state }) {
  const tripCodes = new Set(Object.keys(trips.destinations));
  const rings = buildRings(geojson);
  const boxes = Object.fromEntries(geojson.features.map((f) => [f.properties.iso3, bboxOf(f)]));
  const tripView = (code) => computeTripViewState(...size(), trips.meta.originCity, boxes[code]);
  const outlineData = rings.map((r) => ({ iso3: r.iso3, path: at(r.ring, ELEVATION.base + 800) }));
  let hovered = null;

  // 滑鼠停留時的國名提示（HTML，中文字才清楚）
  const tooltip = document.createElement('div');
  tooltip.className = 'map-tooltip';
  tooltip.hidden = true;
  container.appendChild(tooltip);

  const look = (iso3) => countryLook(iso3, { selected: state.selected, tripCodes });

  function layers() {
    const sel = state.selected;
    const hoverRings = hovered
      ? rings.filter((r) => r.iso3 === hovered).map((r) => ({ path: at(r.ring, look(hovered).elevation + 1200) }))
      : [];
    return [
      new GeoJsonLayer({
        id: 'countries',
        data: geojson,
        extruded: true,
        filled: true,
        stroked: false,
        material: false, // 不打光，顏色才會和色碼一致
        pickable: true,
        getElevation: (f) => look(f.properties.iso3).elevation,
        getFillColor: (f) => look(f.properties.iso3).top,
        updateTriggers: { getElevation: sel, getFillColor: sel },
        transitions: TRANSITIONS,
        _subLayerProps: {
          'polygons-fill': {
            type: SlabPolygonLayer,
            // GeoJsonLayer 內部包了一層，原本的 feature 在 __source.object
            getLineColor: (d) => look((d.__source?.object ?? d).properties.iso3).side,
            updateTriggers: { getLineColor: sel },
            // 這裡的設定會蓋掉上面那層，所以三種過場都要再寫一次
            transitions: TRANSITIONS,
          },
        },
      }),
      new PathLayer({
        id: 'country-outlines',
        data: outlineData,
        getPath: (d) => d.path,
        // 有選取時，國界線跟著國家一起淡化
        getColor: (d) => (sel && d.iso3 !== ORIGIN_COUNTRY ? fade(RGB.side) : RGB.side),
        updateTriggers: { getColor: sel },
        getWidth: 1,
        widthUnits: 'pixels',
      }),
      new PathLayer({
        id: 'hover-outline',
        data: hoverRings,
        getPath: (d) => d.path,
        getColor: RGB.hover,
        getWidth: DERIVED.hoverOutlineWidth,
        widthUnits: 'pixels',
      }),
    ];
  }

  function render() {
    deck.setProps({ layers: layers() });
  }

  function onHover(info) {
    const iso3 = info.object?.properties?.iso3;
    const next = iso3 && tripCodes.has(iso3) ? iso3 : null;
    if (next) {
      tooltip.textContent = trips.destinations[next].countryZh;
      tooltip.style.transform = `translate(${info.x + 14}px, ${info.y + 14}px)`;
      tooltip.hidden = false;
    } else {
      tooltip.hidden = true;
    }
    if (next !== hovered) {
      hovered = next;
      render();
    }
  }

  function onClick(info) {
    const iso3 = info?.object?.properties?.iso3;
    if (iso3 && tripCodes.has(iso3)) state.select(iso3);
    else if (!info?.object) state.clear(); // 點海面：取消選取
    // 點到沒有行程的國家：什麼都不做
  }

  function flyTo(viewState) {
    deck.setProps({
      initialViewState: {
        ...viewState,
        transitionDuration: CAMERA.flyMs,
        transitionInterpolator: new FlyToInterpolator({ speed: 2 }),
      },
    });
  }

  function size() {
    const { width, height } = container.getBoundingClientRect();
    return [width, height];
  }

  const deck = new Deck({
    parent: container,
    views: new MapView({ repeat: false }),
    initialViewState: computeInitialViewState(...size()),
    controller: { dragRotate: true, touchRotate: true, keyboard: true },
    layers: [],
    style: { background: COLORS.sea },
    onHover,
    getCursor: ({ isDragging }) => (isDragging ? 'grabbing' : hovered ? 'pointer' : 'grab'),
  });
  render();

  // 自己判斷「單擊」：deck.gl 內建的單擊辨識在這個版本組合下不會觸發（里程碑 3 檢核時發現），
  // 所以改成：按下到放開之間移動很少、時間很短，就算一次點擊，再問 deck.gl 點到哪個國家。
  // 拖曳地圖時移動距離大，不會被當成點擊。
  // 監聽掛在外層容器上（deck.gl 的畫布是非同步建立的，一開始還拿不到）
  let down = null;
  container.addEventListener('pointerdown', (e) => {
    down = e.isPrimary ? { x: e.clientX, y: e.clientY, t: performance.now() } : null;
  });
  container.addEventListener('pointerup', (e) => {
    if (!down || !e.isPrimary) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    const quick = performance.now() - down.t < CLICK.maxMs;
    down = null;
    if (moved > CLICK.maxMovePx || !quick) return;
    const canvas = deck.getCanvas();
    if (!canvas) return;
    const r = canvas.getBoundingClientRect();
    onClick(deck.pickObject({ x: e.clientX - r.left, y: e.clientY - r.top, radius: 2 }));
  });

  state.subscribe((code) => {
    hovered = null;
    tooltip.hidden = true;
    render();
    if (code) flyTo(tripView(code));
    else flyTo(computeInitialViewState(...size()));
  });
  // 開網頁時網址已經帶了國家：直接飛過去
  if (state.selected) {
    flyTo(tripView(state.selected));
  }

  return { deck };
}

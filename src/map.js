// deck.gl 地圖：國家板塊、國界線、滑鼠停留提示、選取後的升高與鏡頭
import { Deck, MapView, WebMercatorViewport, FlyToInterpolator } from '@deck.gl/core';
import { ArcLayer, GeoJsonLayer, IconLayer, PathLayer, ScatterplotLayer, SolidPolygonLayer } from '@deck.gl/layers';
import { PathStyleExtension } from '@deck.gl/extensions';
import { CAMERA, COLORS, DERIVED, ELEVATION, INITIAL_VIEW, ORIGIN_COUNTRY, ROUTE, hexToRgb } from './style.js';
import { arcApex, distanceMeters, groundPath, inFeature, pathMidpoint, routeLines, slicePath } from './routes.js';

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

// 飛機弧線：在 deck.gl 的 ArcLayer 上加兩個效果
// - 虛線：沿著弧線每隔一段就留白（dashes＝整條弧線分成幾段）
// - 長出來：只畫從起點到 progress（0～1）的部分
const arcStyleModule = {
  name: 'arcStyle',
  fs: `\
uniform arcStyleUniforms {
  float progress;
  float dashes;
} arcStyle;
`,
  uniformTypes: { progress: 'f32', dashes: 'f32' },
};
class DashedGrowArcLayer extends ArcLayer {
  getShaders() {
    const shaders = super.getShaders();
    shaders.modules = [...shaders.modules, arcStyleModule];
    shaders.inject = {
      ...shaders.inject,
      'fs:DECKGL_FILTER_COLOR': `
        if (geometry.uv.x > arcStyle.progress) discard;
        if (arcStyle.dashes > 0.0 && fract(geometry.uv.x * arcStyle.dashes) > 0.6) discard;
      `,
    };
    return shaders;
  }
  draw(params) {
    this.state.model?.shaderInputs.setProps({ arcStyle: { progress: this.props.progress, dashes: this.props.dashes } });
    super.draw(params);
  }
}
DashedGrowArcLayer.layerName = 'DashedGrowArcLayer';
DashedGrowArcLayer.defaultProps = { progress: 1, dashes: 0 };

// 交通圖示（SVG，深藍線條＋奶油色圓底）
const INK = COLORS.ink;
const ICON_GLYPH = {
  flight: `<path fill="${INK}" d="M32 11c2.2 0 3.4 2.2 3.4 5v9.6l14.6 8.6v4.6l-14.6-4.4v9.2l5 3.8v3.6l-8.4-2.4-8.4 2.4v-3.6l5-3.8v-9.2L14 38.8v-4.6l14.6-8.6V16c0-2.8 1.2-5 3.4-5z"/>`,
  train: `<rect x="21" y="13" width="22" height="29" rx="5" fill="${INK}"/><rect x="25" y="17" width="14" height="9" rx="1.5" fill="${COLORS.panel}"/><circle cx="26.5" cy="35" r="2.3" fill="${COLORS.panel}"/><circle cx="37.5" cy="35" r="2.3" fill="${COLORS.panel}"/><path d="M24 42l-4 8M40 42l4 8" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`,
  bus: `<rect x="17" y="15" width="30" height="28" rx="5" fill="${INK}"/><rect x="21" y="19" width="22" height="10" rx="1.5" fill="${COLORS.panel}"/><circle cx="24" cy="36" r="2.3" fill="${COLORS.panel}"/><circle cx="40" cy="36" r="2.3" fill="${COLORS.panel}"/><rect x="19" y="43" width="6" height="6" rx="1.5" fill="${INK}"/><rect x="39" y="43" width="6" height="6" rx="1.5" fill="${INK}"/>`,
};
export function iconSvg(mode) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><circle cx="32" cy="32" r="29" fill="${COLORS.panel}" stroke="${INK}" stroke-width="3.5"/>${ICON_GLYPH[mode]}</svg>`;
}
const ICON = Object.fromEntries(
  Object.keys(ICON_GLYPH).map((mode) => [
    mode,
    { id: mode, url: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(iconSvg(mode))}`, width: 64, height: 64 },
  ]),
);
export const MODE_ZH = { flight: '飛機', train: '火車', bus: '巴士' };

// 圖例上的線型示意（SVG）
function legendLine(mode) {
  const c = INK;
  if (mode === 'flight') {
    return `<svg width="44" height="18" viewBox="0 0 44 18" aria-hidden="true"><path d="M3 15 Q22 -5 41 15" fill="none" stroke="${c}" stroke-width="2.5" stroke-dasharray="5 4"/></svg>`;
  }
  if (mode === 'train') {
    return `<svg width="44" height="18" viewBox="0 0 44 18" aria-hidden="true"><path d="M3 9 H41" stroke="${c}" stroke-width="3"/></svg>`;
  }
  return `<svg width="44" height="18" viewBox="0 0 44 18" aria-hidden="true">${[5, 13, 21, 29, 37].map((x) => `<circle cx="${x + 1}" cy="9" r="2" fill="${c}"/>`).join('')}</svg>`;
}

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

export function createMap(container, { geojson, trips, state, onRouteClick }) {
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
  const features = Object.fromEntries(geojson.features.map((f) => [f.properties.iso3, f]));
  const INK_RGB = hexToRgb(COLORS.ink);
  const origin = trips.meta.originCity;
  const raisedZ = ELEVATION.base * ELEVATION.selectedMultiplier;

  // ---- 路線 ----
  // 選了國家之後，先算好整條路線（完整形狀），動畫時再依 progress 截取
  let route = null; // { code, lines: [{ mode, dirs, lane, path | source/target, iconAt }] }
  let progress = 0; // 0～1：路線長到哪裡
  let animId = 0;

  function buildRoute(code) {
    const d = trips.destinations[code];
    const destFeature = features[code];
    const from = [origin.lon, origin.lat];
    const to = [d.city.lon, d.city.lat];
    const heightAt = (p) => (inFeature(p, destFeature) ? raisedZ : ELEVATION.base) + ROUTE.lift;
    const km = distanceMeters(from, to) / 1000;
    const lines = routeLines(d).map((l) => {
      if (l.mode === 'flight') {
        const source = [...from, ELEVATION.base + ROUTE.lift];
        const target = [...to, raisedZ + ROUTE.lift];
        const height = ROUTE.arcHeight + l.lane * ROUTE.arcHeightStep;
        return { ...l, source, target, height, dashes: Math.max(6, Math.round(km / ROUTE.flightDashKm)), iconAt: arcApex(source, target, height) };
      }
      const path = groundPath(from, to, { lane: l.lane, heightAt });
      return { ...l, path, iconAt: pathMidpoint(path) };
    });
    return { code, lines, cityAt: [...to, raisedZ + ROUTE.lift] };
  }

  // 路線、城市圓點一律畫在板塊上面：
  // 路線爬上升起的目的地板塊時會穿過它的側牆，圓點也會陷進板塊頂面一半，
  // 不這樣設定的話，路線會看起來斷掉、圓點只剩半個
  const ON_TOP = { depthCompare: 'always' };

  function routeLayers() {
    if (!route) return [];
    const flights = route.lines.filter((l) => l.mode === 'flight');
    const grounds = route.lines.filter((l) => l.mode !== 'flight');
    const visible = (mode) => grounds.filter((l) => l.mode === mode).map((l) => ({ ...l, shown: slicePath(l.path, progress) }));
    const cityPoints = [{ position: [origin.lon, origin.lat, ELEVATION.base + ROUTE.lift] }];
    if (progress >= 1) cityPoints.push({ position: route.cityAt });
    return [
      new DashedGrowArcLayer({
        id: 'route-flight',
        parameters: ON_TOP,
        pickable: true,
        data: flights,
        getSourcePosition: (l) => l.source,
        getTargetPosition: (l) => l.target,
        getSourceColor: INK_RGB,
        getTargetColor: INK_RGB,
        getHeight: (l) => l.height,
        getWidth: ROUTE.widthPx,
        widthUnits: 'pixels',
        numSegments: 120,
        progress,
        dashes: flights[0]?.dashes ?? 0,
      }),
      new PathLayer({
        id: 'route-train',
        parameters: ON_TOP,
        pickable: true,
        data: visible('train'),
        getPath: (l) => l.shown,
        getColor: INK_RGB,
        getWidth: ROUTE.widthPx,
        widthUnits: 'pixels',
        capRounded: true,
        jointRounded: true,
        updateTriggers: { getPath: progress },
      }),
      new PathLayer({
        id: 'route-bus',
        parameters: ON_TOP,
        pickable: true,
        data: visible('bus'),
        getPath: (l) => l.shown,
        getColor: INK_RGB,
        getWidth: ROUTE.widthPx + 2, // 點線比實線粗一點，點才看得清楚
        widthUnits: 'pixels',
        capRounded: true,
        jointRounded: true,
        getDashArray: ROUTE.busDash,
        dashJustified: false,
        extensions: [new PathStyleExtension({ dash: true, highPrecisionDash: true })],
        updateTriggers: { getPath: progress },
      }),
      new ScatterplotLayer({
        id: 'route-cities',
        parameters: ON_TOP,
        data: cityPoints,
        getPosition: (p) => p.position,
        getRadius: ROUTE.dotPx,
        radiusUnits: 'pixels',
        getFillColor: INK_RGB,
        stroked: true,
        getLineColor: hexToRgb(COLORS.panel),
        getLineWidth: 2,
        lineWidthUnits: 'pixels',
        billboard: true,
      }),
      new IconLayer({
        id: 'route-icons',
        pickable: true,
        // 路線長過一半，中點的圖示才出現
        data: progress >= 0.5 ? route.lines : [],
        getPosition: (l) => l.iconAt,
        getIcon: (l) => ICON[l.mode],
        getSize: ROUTE.iconPx,
        sizeUnits: 'pixels',
        billboard: true,
        parameters: ON_TOP, // 圖示也永遠畫在最上層
      }),
    ];
  }

  // 「從漢堡長出來」的動畫；系統設定「減少動態效果」時直接畫完整路線
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  function startGrow() {
    cancelAnimationFrame(animId);
    if (!route || reduceMotion) {
      progress = 1;
      render();
      return;
    }
    progress = 0;
    const t0 = performance.now() + ROUTE.growDelayMs;
    const step = (now) => {
      progress = Math.min(1, Math.max(0, (now - t0) / ROUTE.growMs));
      render();
      if (progress < 1) animId = requestAnimationFrame(step);
    };
    animId = requestAnimationFrame(step);
  }

  // ---- 城市名稱（HTML 疊在地圖上，中文字才清楚）----
  const labelOrigin = document.createElement('div');
  labelOrigin.className = 'city-label city-label--origin';
  labelOrigin.textContent = origin.zh;
  const labelDest = document.createElement('div');
  labelDest.className = 'city-label';
  labelDest.hidden = true;
  container.append(labelOrigin, labelDest);

  // 名稱放在城市點的哪一側：awayFrom 是另一端城市的位置，名稱放在「背對它」的方向，
  // 這樣名稱不會擋住路線和中間的圖示。沒有另一端時放在正上方。
  function placeLabel(el, lonLatZ, awayFrom) {
    const vp = deck.getViewports()[0];
    if (!vp) return;
    const [x, y] = vp.project(lonLatZ);
    let ux = 0;
    let uy = -1;
    if (awayFrom) {
      const [ax, ay] = vp.project(awayFrom);
      const len = Math.hypot(x - ax, y - ay);
      if (len > 1) {
        ux = (x - ax) / len;
        uy = (y - ay) / len;
      }
    }
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    // 從城市點往外推：留 10px 間距，再加上名稱框在這個方向上的半寬／半高
    const k = 10 + Math.abs(ux) * (w / 2) + Math.abs(uy) * (h / 2);
    let left = x + ux * k - w / 2;
    let top = y + uy * k - h / 2;
    // 不要超出地圖，也不要被左下角的圖例蓋住
    const m = 4;
    left = Math.min(Math.max(left, m), vp.width - w - m);
    let bottom = vp.height - m;
    if (left < legend.offsetLeft + legend.offsetWidth + m) bottom = Math.min(bottom, legend.offsetTop - m);
    top = Math.min(Math.max(top, m), bottom - h);
    const inside = x >= 0 && y >= 0 && x <= vp.width && y <= vp.height;
    el.style.visibility = inside ? 'visible' : 'hidden';
    el.style.transform = `translate(${left}px, ${top}px)`;
  }
  function updateLabels() {
    const originAt = [origin.lon, origin.lat, ELEVATION.base + ROUTE.lift];
    placeLabel(labelOrigin, originAt, route?.cityAt);
    const showDest = route && progress >= 1;
    labelDest.hidden = !showDest;
    if (showDest) {
      labelDest.textContent = trips.destinations[route.code].city.zh;
      placeLabel(labelDest, route.cityAt, originAt);
    }
  }

  // ---- 圖例 ----
  const legend = document.createElement('div');
  legend.className = 'map-legend';
  legend.innerHTML = `
    <p class="legend-title">交通方式</p>
    <ul>
      ${['flight', 'train', 'bus']
        .map((m) => `<li>${legendLine(m)}<span class="legend-icon">${iconSvg(m)}</span><span>${MODE_ZH[m]}</span></li>`)
        .join('')}
    </ul>
    <p class="legend-note">示意路線，非實際行駛路徑</p>
  `;
  container.appendChild(legend);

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
      ...routeLayers(),
    ];
  }

  function render() {
    deck.setProps({ layers: layers() });
  }

  let hoverRoute = false;
  function onHover(info) {
    hoverRoute = Boolean(info.layer?.id?.startsWith('route-') && info.object?.dirs);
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
    // 點到路線或圖示：讓面板捲到那一段交通的明細
    if (info?.layer?.id?.startsWith('route-') && info.object?.dirs) {
      onRouteClick?.(info.object.dirs);
      return;
    }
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
    onAfterRender: updateLabels,
    getCursor: ({ isDragging }) => (isDragging ? 'grabbing' : hovered || hoverRoute ? 'pointer' : 'grab'),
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
    // 半徑放寬到 6px，細細的路線比較好點到
    onClick(deck.pickObject({ x: e.clientX - r.left, y: e.clientY - r.top, radius: 6 }));
  });

  state.subscribe((code) => {
    hovered = null;
    tooltip.hidden = true;
    route = code ? buildRoute(code) : null;
    startGrow();
    if (code) flyTo(tripView(code));
    else flyTo(computeInitialViewState(...size()));
  });
  // 開網頁時網址已經帶了國家：直接飛過去
  if (state.selected) {
    route = buildRoute(state.selected);
    startGrow();
    flyTo(tripView(state.selected));
  }

  return {
    deck,
    // 給自動測試用：目前畫了哪些路線、長到哪裡
    routeInfo: () => ({
      progress,
      lines: route
        ? route.lines.map((l) => ({
            mode: l.mode,
            dirs: l.dirs,
            iconAt: l.iconAt,
            path: l.path, // 地面線經過的每一點（飛機弧線沒有）
            cityAt: route.cityAt,
            from: l.source ?? l.path[0],
            to: l.target ?? l.path[l.path.length - 1],
          }))
        : [],
    }),
  };
}

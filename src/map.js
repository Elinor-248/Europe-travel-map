// deck.gl 地圖：國家板塊、國界線
import { Deck, MapView, WebMercatorViewport } from '@deck.gl/core';
import { GeoJsonLayer, PathLayer, SolidPolygonLayer } from '@deck.gl/layers';
import { COLORS, ELEVATION, INITIAL_VIEW, ORIGIN_COUNTRY, hexToRgb } from './style.js';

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

const RGB = {
  top: hexToRgb(COLORS.countryTop),
  side: hexToRgb(COLORS.countrySide),
  originTop: hexToRgb(COLORS.originTop),
  originSide: hexToRgb(COLORS.originSide),
};

// 每個國家的頂面顏色
function topColor(feature) {
  return feature.properties.iso3 === ORIGIN_COUNTRY ? RGB.originTop : RGB.top;
}
// 每個國家的側面顏色
function sideColor(feature) {
  return feature.properties.iso3 === ORIGIN_COUNTRY ? RGB.originSide : RGB.side;
}

// 國界線：把每個國家的外框變成畫在板塊頂面上的線（稍微抬高一點，避免和頂面互相閃爍）
function buildOutlines(geojson) {
  const z = ELEVATION.base + 800;
  const paths = [];
  for (const f of geojson.features) {
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    for (const poly of polys) {
      for (const ring of poly) {
        paths.push({ iso3: f.properties.iso3, path: ring.map(([x, y]) => [x, y, z]) });
      }
    }
  }
  return paths;
}

// 算出「整個歐洲都在畫面內」的鏡頭位置
export function computeInitialViewState(width, height) {
  const isMobile = window.innerWidth <= INITIAL_VIEW.mobileMaxWidth;
  const bounds = isMobile ? INITIAL_VIEW.boundsMobile : INITIAL_VIEW.bounds;
  const fit = new WebMercatorViewport({ width, height }).fitBounds(bounds, {
    padding: Math.round(Math.min(width, height) * 0.04),
  });
  return {
    longitude: fit.longitude,
    // 仰角會讓靠近鏡頭的南歐被放大，所以中心往南挪一點、再拉遠一點
    latitude: fit.latitude - 1,
    zoom: fit.zoom - 0.05,
    pitch: INITIAL_VIEW.pitch,
    bearing: INITIAL_VIEW.bearing,
    minZoom: 1.5,
    maxZoom: 8,
  };
}

export function createMap(container, { geojson }) {
  const { width, height } = container.getBoundingClientRect();
  const outlines = buildOutlines(geojson);

  function layers() {
    return [
      new GeoJsonLayer({
        id: 'countries',
        data: geojson,
        extruded: true,
        filled: true,
        stroked: false,
        material: false, // 不打光，顏色才會和色碼一致
        getElevation: ELEVATION.base,
        getFillColor: topColor,
        transitions: { getElevation: ELEVATION.transitionMs, getFillColor: ELEVATION.transitionMs },
        _subLayerProps: {
          'polygons-fill': {
            type: SlabPolygonLayer,
            // GeoJsonLayer 內部包了一層，原本的 feature 在 __source.object
            getLineColor: (d) => sideColor(d.__source?.object ?? d),
          },
        },
      }),
      new PathLayer({
        id: 'country-outlines',
        data: outlines,
        getPath: (d) => d.path,
        getColor: RGB.side,
        getWidth: 1,
        widthUnits: 'pixels',
        widthMinPixels: 1,
      }),
    ];
  }

  const deck = new Deck({
    parent: container,
    views: new MapView({ repeat: false }),
    initialViewState: computeInitialViewState(width, height),
    controller: { dragRotate: true, touchRotate: true, keyboard: true },
    layers: layers(),
    style: { background: COLORS.sea },
  });

  return { deck };
}

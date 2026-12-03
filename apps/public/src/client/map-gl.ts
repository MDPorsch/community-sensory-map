// The vector map (MapLibre GL JS), loaded lazily by the Explore page. The look is MapTiler Outdoor v4 (a light and a dark variant
// that follow the appearance the visitor chose); a clearly labelled placeholder drawn from a small GeoJSON fixture is used locally
// and in tests, so the layout can be judged with no account and no network. The pins are ordinary buttons placed over the map
// (real keyboard targets with names), grouped when they would overlap, and the whole thing is optional: the list is a complete
// alternative, a tile failure only produces a message, and WebGL being unavailable makes the page fall back to the list.
//
// Motion: the map never moves by itself. It opens fitted to the places, rotation and tilt gestures are off, and the only way to
// a tilted view is the explicit "Show hills" button (Terrain RGB, a jump rather than an animation). Zoom and framing animate
// briefly unless the visitor prefers reduced motion.
import * as maplibregl from 'maplibre-gl';
import { groupPins } from '../../../../packages/shared/src/map-cluster.ts';
import type { MapApi, MapOptions, MapPlace } from './map-api.ts';
import { clusterElement, pinElement } from './pins.ts';

maplibregl.setWorkerUrl('/assets/vendor/maplibre/maplibre-gl-worker.mjs');

const GROUP_RADIUS = 40; // px: pins closer than this are grouped
const reduced = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const css = (name: string, fallback: string): string => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
const isDark = (): boolean => {
  const t = document.documentElement.getAttribute('data-theme');
  return t === 'dark' || t === 'contrast' || (t === null && window.matchMedia('(prefers-color-scheme: dark)').matches);
};

/** The placeholder basemap: land, two parks, the river and a street grid, from the current appearance's colours. Never mistaken for a real map. */
function mockStyle(): maplibregl.StyleSpecification {
  const river: [number, number][] = [[-1.69, 54.9655], [-1.665, 54.9628], [-1.642, 54.9662], [-1.625, 54.9672], [-1.61, 54.9686], [-1.595, 54.9693], [-1.575, 54.97], [-1.55, 54.9755]];
  const band = (dy: number): [number, number][] => river.map(([x, y]) => [x, y + dy]);
  const riverPoly = [...band(0.0009), ...band(-0.0009).reverse()];
  const rect = (w: number, s: number, e: number, n: number): [number, number][] => [[w, s], [e, s], [e, n], [w, n], [w, s]];
  const roads: [number, number][][] = [];
  for (let x = -1.69; x <= -1.55; x += 0.011) roads.push([[x, 54.935], [x + 0.004, 55.015]]);
  for (let y = 54.935; y <= 55.015; y += 0.009) roads.push([[-1.69, y], [-1.55, y + 0.003]]);
  const feature = (kind: string, coordinates: unknown, type: 'Polygon' | 'LineString') => ({ type: 'Feature' as const, properties: { kind }, geometry: { type, coordinates } as never });
  return {
    version: 8,
    sources: {
      mock: {
        type: 'geojson',
        data: {
          type: 'FeatureCollection',
          features: [
            feature('park', [rect(-1.6215, 54.9825, -1.6105, 54.9885)], 'Polygon'),
            feature('park', [rect(-1.612, 54.9405, -1.597, 54.9475)], 'Polygon'),
            feature('water', [riverPoly], 'Polygon'),
            ...roads.map((r) => feature('road', r, 'LineString')),
          ],
        },
      },
    },
    layers: [
      { id: 'land', type: 'background', paint: { 'background-color': css('--map-land', '#E8EFDC') } },
      { id: 'parks', type: 'fill', source: 'mock', filter: ['==', 'kind', 'park'], paint: { 'fill-color': css('--map-park', '#D2E2C2') } },
      { id: 'water', type: 'fill', source: 'mock', filter: ['==', 'kind', 'water'], paint: { 'fill-color': css('--map-water', '#C9DEE5') } },
      { id: 'road-edge', type: 'line', source: 'mock', filter: ['==', 'kind', 'road'], paint: { 'line-color': css('--map-edge', '#D9DFCB'), 'line-width': 6 } },
      { id: 'road', type: 'line', source: 'mock', filter: ['==', 'kind', 'road'], paint: { 'line-color': css('--map-road', '#FFFFFF'), 'line-width': 4 } },
    ],
  };
}

const styleUrl = (o: MapOptions): string => {
  const id = isDark() && o.style === 'outdoor-v4' ? 'outdoor-v4-dark' : o.style;
  return `https://api.maptiler.com/maps/${encodeURIComponent(id)}/style.json?key=${encodeURIComponent(o.key)}`;
};

function create(container: HTMLElement, o: MapOptions): MapApi {
  const [west, south, east, north] = o.bounds;
  const cityBounds = new maplibregl.LngLatBounds([west, south], [east, north]);
  const real = o.mode === 'maptiler';
  const map = new maplibregl.Map({
    container,
    style: real ? styleUrl(o) : mockStyle(),
    bounds: cityBounds,
    fitBoundsOptions: { padding: 24, animate: false },
    maxBounds: [[west - (east - west) * 0.5, south - (north - south) * 0.5], [east + (east - west) * 0.5, north + (north - south) * 0.5]],
    minZoom: 9,
    maxZoom: 18,
    maxPitch: 0,
    pitchWithRotate: false,
    dragRotate: false,
    touchPitch: false,
    keyboard: true,
    attributionControl: false,
    canvasContextAttributes: { antialias: true },
  });
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  map.addControl(new maplibregl.AttributionControl(real ? { compact: false } : { compact: false, customAttribution: '<span class="mock-tag">Placeholder map: no real map tiles are loaded</span>' }), 'bottom-right');
  const loading = document.getElementById('map-loading');
  const loaded = (): void => loading?.setAttribute('hidden', '');
  let ready = false;
  map.once('load', () => {
    ready = true;
    loaded();
  });
  map.once('error', loaded); // a refused style must not leave a "loading" sheet over the pins
  window.setTimeout(loaded, 8000);

  new ResizeObserver(() => map.resize()).observe(container);

  // ---- Tile and style failures: say so, keep the pins and the list ---------------------------------------------------
  let failures = 0;
  map.on('error', (e) => {
    const err = e.error as { status?: number } | undefined;
    const info = e as unknown as { sourceId?: string; tile?: unknown };
    if (!ready) {
      // The style itself would not load (a refused key, no network): there is no map to wait for, only the pins and the list.
      o.onTileProblem(true);
      return;
    }
    if (info.sourceId !== undefined || err?.status !== undefined || info.tile !== undefined) {
      failures += 1;
      if (failures >= 3) o.onTileProblem(true);
    }
  });
  map.on('sourcedata', (e) => {
    if (e.isSourceLoaded && failures > 0) {
      failures = 0;
      o.onTileProblem(false);
    }
  });

  // ---- Pins: one button per place, grouped where they would overlap -----------------------------------------------------
  let places: MapPlace[] = [];
  let shown = new Set<string>();
  let selected: string | null = null;
  let hot: string | null = null;
  const pins = new Map<string, { el: HTMLButtonElement; marker: maplibregl.Marker }>();
  let groups: maplibregl.Marker[] = [];

  const makePin = (p: MapPlace): { el: HTMLButtonElement; marker: maplibregl.Marker } => {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'pin';
    el.append(pinElement(p.category));
    el.setAttribute('aria-label', `${p.name}, ${p.kind}. Show this place in the list`);
    el.addEventListener('click', (ev) => {
      ev.stopPropagation();
      o.onSelect(p.id);
    });
    return { el, marker: new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat([p.longitude, p.latitude]) };
  };

  const paint = (): void => {
    for (const [id, pin] of pins) {
      pin.el.classList.toggle('selected', id === selected);
      pin.el.classList.toggle('hot', id === hot);
      pin.el.style.zIndex = id === selected ? '5' : id === hot ? '4' : '';
    }
  };

  const draw = (): void => {
    for (const g of groups) g.remove();
    groups = [];
    const visible = places.filter((p) => shown.has(p.id));
    const free = visible.filter((p) => p.id === selected); // the chosen place is always its own pin
    const rest = visible.filter((p) => p.id !== selected);
    const atMax = map.getZoom() >= 17.5;
    const points = rest.map((p) => {
      const s = map.project([p.longitude, p.latitude]);
      return { id: p.id, x: s.x, y: s.y };
    });
    const grouped = atMax ? points.map((pt) => ({ ids: [pt.id], x: pt.x, y: pt.y })) : groupPins(points, GROUP_RADIUS);
    const single = new Set<string>(free.map((p) => p.id));
    for (const g of grouped) {
      if (g.ids.length === 1) single.add(g.ids[0] as string);
      else {
        const members = rest.filter((p) => g.ids.includes(p.id));
        const el = document.createElement('button');
        el.type = 'button';
        el.className = 'cluster';
        el.append(clusterElement(members.length));
        el.setAttribute('aria-label', `${members.length} places close together: ${members.map((m) => m.name).join(', ')}. Zoom in to see them separately`);
        el.addEventListener('click', (ev) => {
          ev.stopPropagation();
          const b = new maplibregl.LngLatBounds();
          for (const m of members) b.extend([m.longitude, m.latitude]);
          map.fitBounds(b, { padding: 80, maxZoom: 17, duration: reduced() ? 0 : 300 });
        });
        const at = map.unproject([g.x, g.y]);
        groups.push(new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat(at).addTo(map));
      }
    }
    for (const p of places) {
      const pin = pins.get(p.id);
      if (!pin) continue;
      const on = single.has(p.id);
      const added = pin.marker.getElement().isConnected;
      if (on && !added) pin.marker.addTo(map);
      else if (!on && added) pin.marker.remove();
    }
    paint();
  };
  map.on('zoomend', draw);
  map.on('resize', draw);

  const frame = (animate: boolean): void => {
    const pts = places.filter((p) => shown.has(p.id));
    const b = new maplibregl.LngLatBounds();
    for (const p of pts) b.extend([p.longitude, p.latitude]);
    const target = pts.length > 0 ? b : cityBounds;
    map.fitBounds(target, { padding: { top: 72, bottom: 72, left: 56, right: 56 }, maxZoom: 15, animate: animate && !reduced(), duration: 300 });
  };

  // ---- Hills: the Terrain RGB source that the Outdoor style already carries, switched on only when asked ----------------
  let hillsOn = false;
  const hillsAvailable = real && o.style.startsWith('outdoor');
  const applyHills = (): void => {
    if (!hillsAvailable) return;
    if (hillsOn) {
      map.setMaxPitch(60);
      map.setTerrain({ source: 'terrain-rgb', exaggeration: 1.4 });
      map.jumpTo({ pitch: 55 });
    } else {
      map.setTerrain(null);
      map.jumpTo({ pitch: 0 });
      map.setMaxPitch(0);
    }
  };

  // ---- Follow the appearance ------------------------------------------------------------------------------------------------------
  const restyle = (): void => {
    map.setStyle(real ? styleUrl(o) : mockStyle());
    if (hillsOn) map.once('styledata', () => applyHills());
  };
  new MutationObserver(restyle).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', restyle);

  let movedCb: (() => void) | null = null;
  map.on('moveend', () => movedCb?.());

  return {
    hillsAvailable,
    getView: () => ({ lng: map.getCenter().lng, lat: map.getCenter().lat, zoom: map.getZoom() }),
    setView: (v) => map.jumpTo({ center: [v.lng, v.lat], zoom: v.zoom }),
    onMoved: (cb) => {
      movedCb = cb;
    },
    setPlaces(next) {
      for (const pin of pins.values()) pin.marker.remove();
      pins.clear();
      places = [...next];
      for (const p of places) pins.set(p.id, makePin(p));
      shown = new Set(places.map((p) => p.id));
      draw();
      frame(false);
    },
    show(ids) {
      shown = new Set(ids);
      draw();
    },
    select(id) {
      selected = id;
      draw();
    },
    hot(id) {
      hot = id;
      paint();
    },
    retryTiles() {
      failures = 0;
      o.onTileProblem(false);
      map.setStyle(real ? styleUrl(o) : mockStyle());
    },
    invalidate() {
      map.resize();
    },
    zoomBy(delta) {
      if (reduced()) map.jumpTo({ zoom: map.getZoom() + delta });
      else map.easeTo({ zoom: map.getZoom() + delta, duration: 200 });
    },
    fit() {
      frame(true);
    },
    setHills(on) {
      if (!hillsAvailable) return false;
      hillsOn = on;
      applyHills();
      return hillsOn;
    },
  };
}

window.SensoryMap = { create };

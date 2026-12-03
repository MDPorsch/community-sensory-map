// The map (lazy: loaded only when the explore page decides to show it). Leaflet, one raster layer, zoom limit 18,
// restricted to the city bounds, attribution always visible, pins that are real keyboard targets, and a placeholder tile
// layer that draws locally (no network) until a MapTiler key exists. The list is the complete alternative: nothing here
// is required to use the product, and a tile failure only produces a message and a retry.
import L from 'leaflet';
import type { MapApi, MapOptions, MapPlace } from './map-api.ts';
import { pinElement } from './pins.ts';

const css = (name: string, fallback: string): string => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

/** Deterministic 0..1 value from tile coordinates, so a given tile always looks the same. */
function hash(x: number, y: number, z: number, salt: number): number {
  let h = Math.imul(x + 0x9e37, 0x85ebca6b) ^ Math.imul(y + 0x1b87, 0xc2b2ae35) ^ Math.imul(z + 0x51, 0x27d4eb2f) ^ salt;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** A quiet placeholder basemap drawn with canvas: land, a park or two, water, a street grid. Never mistaken for a real map. */
const MockTiles = L.GridLayer.extend({
  createTile(coords: L.Coords): HTMLElement {
    const tile = document.createElement('canvas');
    tile.width = 256;
    tile.height = 256;
    const g = tile.getContext('2d');
    if (!g) return tile;
    const { x, y, z } = coords;
    g.fillStyle = css('--map-land', '#E8EFDC');
    g.fillRect(0, 0, 256, 256);
    if (hash(x, y, z, 1) > 0.62) {
      g.fillStyle = css('--map-park', '#D2E2C2');
      g.beginPath();
      g.roundRect(24 + hash(x, y, z, 2) * 60, 24 + hash(x, y, z, 3) * 60, 90 + hash(x, y, z, 4) * 70, 80 + hash(x, y, z, 5) * 60, 36);
      g.fill();
    }
    if (hash(x, y, z, 6) > 0.8) {
      g.fillStyle = css('--map-water', '#D3E3E1');
      g.beginPath();
      g.moveTo(0, 150 + hash(x, y, z, 7) * 60);
      g.bezierCurveTo(90, 110, 170, 220, 256, 160 + hash(x, y, z, 8) * 40);
      g.lineTo(256, 256);
      g.lineTo(0, 256);
      g.fill();
    }
    const roads = (): void => {
      g.beginPath();
      const gx = 64 + Math.floor(hash(x, y, z, 9) * 3) * 48;
      const gy = 56 + Math.floor(hash(x, y, z, 10) * 3) * 56;
      g.moveTo(gx, 0); g.lineTo(gx, 256);
      g.moveTo(0, gy); g.lineTo(256, gy);
      g.moveTo(0, 240 - gy * 0.5); g.lineTo(256, 20 + gy * 0.6);
      g.stroke();
    };
    g.lineCap = 'round';
    g.strokeStyle = css('--map-edge', '#D9DFCB');
    g.lineWidth = 12;
    roads();
    g.strokeStyle = css('--map-road', '#FFFFFF');
    g.lineWidth = 8;
    roads();
    return tile;
  },
});

const MAPTILER_ATTRIBUTION =
  '<a href="https://www.maptiler.com/copyright/" target="_blank" rel="noopener">&copy; MapTiler</a> <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">&copy; OpenStreetMap contributors</a>';

function create(container: HTMLElement, o: MapOptions): MapApi {
  const [west, south, east, north] = o.bounds;
  const bounds = L.latLngBounds([south, west], [north, east]);
  const map = L.map(container, { minZoom: 8, maxZoom: 18, maxBounds: bounds.pad(0.5), maxBoundsViscosity: 1, keyboard: true, attributionControl: false, zoomControl: false });
  L.control.attribution({ prefix: false }).addTo(map);
  map.fitBounds(bounds);
  document.getElementById('map-loading')?.setAttribute('hidden', ''); // Leaflet draws at once: nothing to wait for

  let failures = 0;
  let tiles: L.GridLayer;
  if (o.mode === 'maptiler') {
    // 256 px tiles: one request unit each on MapTiler's free plan (the default 512 px tiles cost four).
    tiles = L.tileLayer(`https://api.maptiler.com/maps/${encodeURIComponent(o.style)}/256/{z}/{x}/{y}.png?key=${encodeURIComponent(o.key)}`, {
      tileSize: 256, maxZoom: 18, attribution: MAPTILER_ATTRIBUTION, crossOrigin: 'anonymous',
    });
    tiles.on('tileerror', () => {
      failures += 1;
      if (failures >= 3) o.onTileProblem(true);
    });
    tiles.on('tileload', () => {
      if (failures > 0) {
        failures = 0;
        o.onTileProblem(false);
      }
    });
  } else {
    tiles = new (MockTiles as unknown as new (opts: L.GridLayerOptions) => L.GridLayer)({ tileSize: 256, maxZoom: 18, attribution: '<span class="mock-tag">Placeholder map: no real map tiles are loaded</span>' });
    // The placeholder follows the appearance (light, dark, high contrast) the visitor chose.
    new MutationObserver(() => tiles.redraw()).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => tiles.redraw());
  }
  tiles.addTo(map);

  const markers = new Map<string, L.Marker>();
  const layer = L.layerGroup().addTo(map);
  const label = (m: L.Marker, p: MapPlace): void => {
    const el = m.getElement();
    if (!el) return;
    el.setAttribute('role', 'button');
    el.setAttribute('aria-label', `${p.name}, ${p.kind}. Show this place in the list`);
    el.setAttribute('tabindex', '0');
    el.addEventListener('keydown', (e) => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        o.onSelect(p.id);
      }
    });
  };

  let movedCb: (() => void) | null = null;
  map.on('moveend', () => movedCb?.());
  return {
    getView: () => ({ lng: map.getCenter().lng, lat: map.getCenter().lat, zoom: map.getZoom() }),
    setView: (v) => map.setView([v.lat, v.lng], v.zoom, { animate: false }),
    onMoved: (cb) => {
      movedCb = cb;
    },
    hillsAvailable: false,
    setHills: () => false,
    zoomBy(delta) {
      map.setZoom(map.getZoom() + delta);
    },
    fit() {
      const ids = [...markers.keys()].filter((id) => layer.hasLayer(markers.get(id) as L.Marker));
      const pts = ids.map((id) => (markers.get(id) as L.Marker).getLatLng());
      map.fitBounds(pts.length > 0 ? L.latLngBounds(pts) : bounds, { padding: [48, 48], maxZoom: 16 });
    },
    setPlaces(places) {
      layer.clearLayers();
      markers.clear();
      for (const p of places) {
        const m = L.marker([p.latitude, p.longitude], { icon: L.divIcon({ className: 'pin', html: pinElement(p.category), iconSize: [32, 40], iconAnchor: [16, 38] }), keyboard: true, title: p.name, riseOnHover: true });
        m.on('click', () => o.onSelect(p.id));
        m.addTo(layer);
        label(m, p);
        markers.set(p.id, m);
      }
      if (places.length > 0) map.fitBounds(L.latLngBounds(places.map((p) => [p.latitude, p.longitude] as [number, number])), { padding: [48, 48], maxZoom: 16 });
    },
    show(ids) {
      for (const [id, m] of markers) {
        if (ids.has(id)) {
          if (!layer.hasLayer(m)) m.addTo(layer);
        } else layer.removeLayer(m);
      }
    },
    select(id) {
      for (const [k, m] of markers) m.getElement()?.classList.toggle('selected', k === id);
    },
    hot(id) {
      for (const [k, m] of markers) m.getElement()?.classList.toggle('hot', k === id);
    },
    retryTiles() {
      failures = 0;
      o.onTileProblem(false);
      tiles.redraw();
    },
    invalidate() {
      map.invalidateSize();
    },
  };
}

window.SensoryMap = { create };

# Mapping: Outdoor v4, the renderer decision and the hills view

Measured on the DEPLOYED staging site in real Chromium (3 Dec 2026), cold cache, median of 2 runs, MapTiler free-plan request weights from its pricing page (vector tile 1, 256 px raster tile 1, 512 px raster tile 4; style JSON, TileJSON, fonts and sprites free). "Desktop" is 1440x900 at 2x on a fast connection; "phone" is 390x844 at 3x with the CPU slowed 4x on a 4 Mbps, 80 ms connection. The script is `npm run measure:map` (`scripts/measure-map.mjs`, run against staging because the key works only there); requests made by the map's worker thread are counted.

| | Leaflet, raster 512 px tiles (what staging used) | Leaflet, raster 256 px tiles (now the no-WebGL fallback) | MapLibre GL, vector Outdoor v4 (now the default) |
|---|---|---|---|
| MapTiler request units, first load, desktop / phone | 140 / 60 | about 35 / 15 (35 / 15 tiles at 1 unit each) | 20 / 20 |
| Units for two zoom steps, desktop / phone | +160 / +72 | not measured | +20 / +22 |
| Units for a visit (load + two zooms), desktop / phone | 300 / 132 | about 70 / 30 | 40 / 42 |
| Visits a month on the free 100,000 units, desktop / phone | about 330 / 760 | about 1,400 / 3,300 | about 2,500 / 2,400 |
| MapTiler data, first load, desktop / phone | 1.1 MB / 0.7 MB | smaller (256 px) | 1.5 MB / 1.2 MB |
| Map code | 48 KB gzip (Leaflet and ours) | the same | 303 KB gzip (MapLibre and ours) plus a 159 KB gzip worker; loaded only when the map opens |
| Time to pins usable, desktop / phone | 0.5 s / 1.1 s | n/a | 0.9 s / 1.5 s |
| Time until the map stops loading, desktop / phone | 1.9 s / 3.6 s | n/a | 3.1 s / 5.3 s (throttled phone) |
| JavaScript memory | 4 MB | 4 MB | 17 MB |
| Retina sharpness, dark variant, rotation-free hills view | blurry unless 512 px tiles; no dark; no hills | same | crisp vector text, `outdoor-v4-dark`, optional hills |

**Decision (ADR-0008): MapLibre GL JS with the vector Outdoor v4 style is the default; Leaflet with 256 px raster tiles is kept, lazily loaded, only for devices that cannot give WebGL.** The reason is not looks alone: the raster set-up on staging cost 140 units a page on desktop (a 512 px tile costs four), which would have exhausted the free plan after about 330 visits; the vector map costs a seventh of that, is crisp at any pixel density, has a dark variant that follows the appearance, and is the only one of the three that can show relief. The price is real: 17 MB of memory, about 460 KB gzip of code (loaded on demand, so the complete list is usable before it arrives), and a map that is slower to settle on a throttled phone (the pins are usable at 1.5 s; the last tile at 5.3 s). The list is complete without any of it.

## Outdoor v4 at Newcastle and Gateshead
It shows what the city is: the Tyne gorge and its bridges, the Quayside, the Town Moor, Exhibition Park and Saltwell Park as green, relief shading across Gateshead's hills, cycleways (the pink Hadrian's Cycleway) and bus stops. It is busier than Dataviz Light: the dashed cycleways and bus-stop icons compete with the pins at the busiest zoom levels, so the pins have a light outline and the selected pin a ring. If testers find it too busy the dataviz or topo style can be chosen with `MAP_STYLE_ID` with no code change (the dark variant exists for `outdoor-v4` only).

## Terrain: what the supplied datasets are for
- **`terrain-quantized-mesh-v2`** is a Cesium format (its tiles are served as `application/vnd.quantized-mesh`; the layer file is `layer.json`). It is for a CesiumJS globe. MapLibre, Leaflet and MapTiler SDK JS do not read it, and a raster tile layer cannot show it. It was reachable with the key (HTTP 200) and is **not used**: CesiumJS would be a second, much larger library for a feature we offer as optional.
- **`terrain-rgb-v2`** (a `raster-dem` source: elevation encoded in the pixels of WebP tiles to zoom 14) is what MapLibre reads. The Outdoor v4 style already carries it as its `terrain-rgb` source (it draws the relief shading from it), so the hills view needs no extra source or dependency, only `map.setTerrain({ source: 'terrain-rgb', exaggeration: 1.4 })`.

**The hills view** (the mountain button on the map, off by default): one explicit press tilts the map to 55 degrees with the relief raised; pressing again returns to the flat, top-down view. It is a jump, not an animation; rotation and tilt gestures stay off in both views; nothing moves by itself. It costs more data when used: +58 units and 1.6 MB on desktop, +26 units and 1.2 MB on the throttled phone (it settles in 6 to 9 s there), and the many bus-stop icons make the tilted map busy. That is why it is optional and why its button says what it does. It is shown only where it is available (the real Outdoor map), never on the placeholder map.

## Attribution and terms
"© MapTiler © OpenStreetMap contributors" is always visible on the map (MapLibre's own attribution control, not compact), and the MapTiler logo is shown, as the free plan requires. The free plan is described as for testing, prototyping, personal or non-commercial use; whether a charity pilot qualifies was not stated on the page and is for the owner to confirm with MapTiler before launch. The pricing page also lists 5,000 "sessions" a month for SDK map loads; whether plain MapLibre loads count as sessions was not stated, so it is an open item rather than a measured one.

## Where things are
`apps/public/src/client/map-gl.ts` (vector map and hills), `map.ts` (the raster fallback), `pins.ts` (pins and groups), `packages/shared/src/map-cluster.ts` (collision grouping, unit-tested), `MAP_ENGINE` (`gl` by default; `leaflet` forces the fallback), `?engine=gl|leaflet` (everywhere except production, to compare), `MAP_STYLE_ID` (`outdoor-v4`).

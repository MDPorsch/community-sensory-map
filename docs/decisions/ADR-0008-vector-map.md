# ADR-0008: Vector map (MapLibre GL JS) with Outdoor v4, and an optional hills view

Date: 3 December 2026 | Status: accepted | Decider: the agent, on the owner's brief (replace Dataviz Light with Outdoor v4; evaluate MapLibre and terrain; "measure before replacing the mapping library")

## Context
The owner asked for MapTiler Outdoor v4, an evaluated terrain option, and no change of map library without measured justification and without unnecessary dependencies. Staging used Leaflet with raster tiles.

## Decision
Adopt MapLibre GL JS 6.20.0 (BSD-3-Clause, exact pin) as the default renderer for the vector Outdoor v4 style (light, and the `outdoor-v4-dark` variant), with an explicit, optional hills view from Terrain RGB v2. Keep Leaflet, loaded only on devices without WebGL, now using 256 px raster tiles. `MAP_ENGINE=leaflet` forces the fallback.

## Evidence (docs/MAPPING.md)
Measured on staging: the raster set-up cost 140 MapTiler units a desktop page (512 px tiles cost 4 each) against 20 for the vector map, so the free plan would serve about 330 visits a month against about 2,500. The vector map adds about 460 KB gzip of code (lazy) and 13 MB of memory and is slower to settle on a throttled phone; the list is unaffected.

## Not chosen
- Stay on Leaflet and raster: 7x the request cost and no path to relief or a dark map.
- MapTiler SDK JS: wraps MapLibre and adds a dependency and session counting for features plain MapLibre already gives.
- CesiumJS for `terrain-quantized-mesh-v2`: a globe engine many times the size, for an optional feature.

## Consequences
One runtime dependency is added (`maplibre-gl`); the dependency allowlist test names it. The content-security policy gains `img-src blob:` on the map route only. The pins are DOM buttons placed over the map (real keyboard targets), grouped by a unit-tested function; they are not map layers, so they never fall victim to label collision. Whether a charity pilot is covered by MapTiler's free plan, and whether plain MapLibre loads count as sessions, are open items for the owner.

// The contract between the explore page script and the lazily loaded map bundle (types only; nothing here is shipped).
export interface MapPlace {
  id: string;
  name: string;
  kind: string;
  latitude: number;
  longitude: number;
}

export interface MapOptions {
  /** "mock" draws a clearly labelled placeholder (local and test only); "maptiler" loads real raster tiles. */
  mode: 'mock' | 'maptiler';
  key: string;
  style: string;
  /** west, south, east, north */
  bounds: readonly [number, number, number, number];
  onSelect: (id: string) => void;
  /** Called with true when tiles keep failing, and with false once they load again. The pins and the list keep working. */
  onTileProblem: (problem: boolean) => void;
}

export interface MapApi {
  setPlaces: (places: readonly MapPlace[]) => void;
  /** Show only these places' pins. */
  show: (ids: ReadonlySet<string>) => void;
  select: (id: string | null) => void;
  hot: (id: string | null) => void;
  retryTiles: () => void;
  invalidate: () => void;
}

declare global {
  interface Window {
    SensoryMap?: { create: (container: HTMLElement, options: MapOptions) => MapApi };
  }
}

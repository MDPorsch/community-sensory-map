// The contract between the explore page script and the lazily loaded map bundle (types only; nothing here is shipped).
export interface MapPlace {
  id: string;
  name: string;
  /** "Museum or gallery": spoken in the pin's name. */
  kind: string;
  /** The category id, which chooses the glyph drawn in the pin. */
  category: string;
  latitude: number;
  longitude: number;
}

export interface MapOptions {
  /** "mock" draws a clearly labelled placeholder (local and test only); "maptiler" loads real tiles. */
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
  zoomBy: (delta: number) => void;
  /** Frame every shown place (or the whole pilot area when none is shown). */
  fit: () => void;
  /** Whether hills (terrain) can be shown by this renderer with this configuration. */
  hillsAvailable: boolean;
  /** Turn the hills view on or off; returns whether it is now on. */
  setHills: (on: boolean) => boolean;
  /** Where the map is looking, and a way back to it (kept only in this tab's history entry, so Back returns to the same view). */
  getView: () => { lng: number; lat: number; zoom: number };
  setView: (v: { lng: number; lat: number; zoom: number }) => void;
  /** Called after the visitor moves or zooms the map. */
  onMoved: (cb: () => void) => void;
}

declare global {
  interface Window {
    SensoryMap?: { create: (container: HTMLElement, options: MapOptions) => MapApi };
  }
}

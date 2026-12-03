// Explore (progressive enhancement). The server renders every place; this script fetches the same lightweight read
// model from the API, validates it, reconciles it with the cards that are actually on the page, runs the shared
// (unit-tested) filter logic and only shows, hides, reorders and re-describes the EXISTING cards with DOM APIs. It also
// owns the Map / List switch, the collapsed Preferences panel and the lazily loaded map. No query parameters, no
// storage, nothing is sent anywhere: choices live in memory only.
//
// Failure model (review findings SM-001..003): every step that can fail happens BEFORE the page is touched (pure
// validate -> reconcile -> filter -> describe), and the one step that touches it is wrapped so that any failure puts the
// complete server-rendered list back exactly as it arrived (order, text, count, visibility) and turns filtering off.
// The map is optional: if it cannot load, a message says so and the list carries on.
import { cardEvidenceView } from '../../../../packages/shared/src/card-view.ts';
import { applyFilters, EMPTY_FILTER } from '../../../../packages/shared/src/filtering.ts';
import type { FilterState, FilterTime } from '../../../../packages/shared/src/filtering.ts';
import { CATEGORY_IDS, FACILITY_IDS, LOCATION_CATEGORIES, LOCATION_CATEGORY_LABELS, TIME_BANDS } from '../../../../packages/shared/src/framework.ts';
import type { CategoryId, FacilityId, LocationCategory, Rating } from '../../../../packages/shared/src/framework.ts';
import { hydrate, reconcile, validateListPayload } from '../../../../packages/shared/src/list-model.ts';
import type { PlaceCard, Reconciliation } from '../../../../packages/shared/src/list-model.ts';
import { ratingsFor } from '../../../../packages/shared/src/preferences.ts';
import type { MapApi } from './map-api.ts';

const $ = (id: string): HTMLElement | null => document.getElementById(id);
const form = $('finder');
const list = $('results');
const count = $('result-count');
const noMatch = $('no-match');
const insufficient = $('insufficient');
const insufficientSummary = $('insufficient-summary');
const insufficientList = $('insufficient-list');
const errorBox = $('filter-error');
const staleNotice = $('stale-notice');
const split = $('split');
const explore = $('explore');

const UNAVAILABLE = 'Filtering is unavailable right now. The full list of places is still shown below.';
const STOPPED = 'Filtering stopped working, so the full list of places is shown again below.';
const MAP_DOWN = 'The map could not load. The list shows every place.';
const TILES_DOWN = 'The map pictures could not load. The pins and the list still work.';

if (form instanceof HTMLFormElement && list && count && noMatch && insufficient && insufficientSummary && insufficientList && errorBox && staleNotice && split && explore) {
  // ---- What the server rendered: captured once, restored in full if anything goes wrong ----------------------------
  const originalOrder: HTMLElement[] = Array.from(list.children).filter((el): el is HTMLElement => el instanceof HTMLElement && !!el.dataset['id']);
  const cards = new Map<string, HTMLElement>(originalOrder.map((li) => [li.dataset['id'] as string, li]));
  const originalCount = count.textContent ?? '';
  interface ElState { text: string; hidden: boolean; className: string; data: Record<string, string> }
  const originalState = new Map<HTMLElement, ElState>();
  const keep = (el: HTMLElement | null): void => {
    if (el) originalState.set(el, { text: el.textContent ?? '', hidden: el.hasAttribute('hidden'), className: el.className, data: { source: el.dataset['source'] ?? '', band: el.dataset['band'] ?? '', filtered: el.dataset['filtered'] ?? 'false' } });
  };
  const hooks = (li: HTMLElement): HTMLElement[] => [
    ...Array.from(li.querySelectorAll<HTMLElement>('[data-line]')),
    ...Array.from(li.querySelectorAll<HTMLElement>('[data-line] .t, [data-line] .range')),
    ...Array.from(li.querySelectorAll<HTMLElement>('[data-role="note"], [data-role="note"] .t, [data-role="basis"]')),
  ];
  for (const li of originalOrder) {
    keep(li);
    for (const el of hooks(li)) keep(el);
  }

  let data: PlaceCard[] | null = null;
  let timer: number | undefined;
  let failed = false;
  let map: MapApi | null = null;
  let view: 'map' | 'list' = 'list';

  /** Run each restoring step on its own so one failing step cannot stop the others. */
  const attempt = (step: () => void): void => {
    try {
      step();
    } catch {
      /* best effort: the next step still runs */
    }
  };

  /** Put the page back exactly as the server sent it, turn filtering off, and say so. */
  const recover = (message: string): void => {
    failed = true;
    window.clearTimeout(timer);
    attempt(() => list.replaceChildren(...originalOrder));
    for (const [el, st] of originalState) {
      attempt(() => {
        el.hidden = st.hidden;
        el.className = st.className;
        for (const [k, v] of Object.entries(st.data)) if (el.dataset[k] !== undefined || v !== '') el.dataset[k] = v;
        if (el.childElementCount === 0 && el.textContent !== st.text) el.textContent = st.text;
      });
    }
    attempt(() => (count.textContent = originalCount));
    attempt(() => (noMatch.hidden = true));
    attempt(() => {
      insufficientList.replaceChildren();
      insufficientSummary.textContent = '';
      insufficient.hidden = true;
    });
    attempt(() => {
      staleNotice.hidden = true;
      staleNotice.replaceChildren();
    });
    attempt(() => map?.show(new Set(cards.keys())));
    attempt(() => form.reset());
    attempt(() => {
      for (const el of Array.from(form.querySelectorAll<HTMLElement>('input, select, button'))) if (el.id !== 'view-map' && el.id !== 'view-list') (el as HTMLInputElement).disabled = true;
    });
    attempt(() => {
      errorBox.textContent = message;
      errorBox.hidden = false;
    });
  };

  // ---- Reading the form ------------------------------------------------------------------------------------------
  const values = (name: string): string[] => Array.from(form.querySelectorAll<HTMLInputElement>(`input[name="${name}"]:checked`)).map((i) => i.value);
  const field = (name: string): string => {
    const el = form.elements.namedItem(name);
    // A radio group is a RadioNodeList whose .value is the checked radio's value (or '' when none is checked).
    return el instanceof RadioNodeList || el instanceof HTMLInputElement || el instanceof HTMLSelectElement ? el.value : '';
  };

  function readState(): FilterState {
    const ratings: Partial<Record<CategoryId, Rating[]>> = {};
    for (const id of CATEGORY_IDS) {
      const chosen = ratingsFor(values(`r-${id}`));
      if (chosen.length > 0) ratings[id] = chosen;
    }
    const facilities: Partial<Record<FacilityId, ['present']>> = {};
    for (const f of FACILITY_IDS) if (values(`f-${f}`).length > 0) facilities[f] = ['present'];
    const time = field('time');
    const source = field('source');
    return {
      ...EMPTY_FILTER,
      query: field('q'),
      categories: values('type').filter((v): v is LocationCategory => (LOCATION_CATEGORIES as readonly string[]).includes(v)),
      ratings,
      time: (TIME_BANDS as readonly string[]).includes(time) && time !== 'unknown' ? (time as FilterTime) : null,
      source: source === 'official' || source === 'community' ? source : 'auto',
      facilities,
      refuge: values('refuge').length > 0,
    };
  }

  /** How many separate preference choices are active (a group counts once however many options are picked). */
  const activeChoices = (s: FilterState): number =>
    Object.keys(s.ratings).length + (s.refuge ? 1 : 0) + (s.time !== null ? 1 : 0) + (s.source !== 'auto' ? 1 : 0) + (Object.keys(s.facilities).length > 0 ? 1 : 0) + (s.categories.length > 0 ? 1 : 0);

  const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
  const setText = (el: Element | null, text: string): void => {
    if (el && el.textContent !== text) el.textContent = text;
  };

  /** Re-describe one card from the read model for the chosen source and time of day (SM-001). */
  function describeCard(li: HTMLElement, card: PlaceCard, state: FilterState): void {
    const v = cardEvidenceView(card, { source: state.source, time: state.time }, explore?.dataset['demo'] === 'true');
    li.dataset['source'] = v.source;
    li.dataset['band'] = v.band ?? '';
    li.dataset['filtered'] = String(v.filtered);
    li.querySelector<HTMLElement>('[data-role="traits"]')?.setAttribute('data-assessed', String(v.assessed));
    for (const l of v.lines) {
      const row = li.querySelector<HTMLElement>(`[data-line="${l.id}"]`);
      if (!row) continue;
      row.classList.toggle('unknown', !l.known);
      setText(row.querySelector('.t'), l.text);
      setText(row.querySelector('.range'), l.range ?? '');
      row.querySelectorAll('.dots i').forEach((dot, i) => dot.classList.toggle('on', (l.mask & (1 << i)) !== 0));
    }
    const note = li.querySelector<HTMLElement>('[data-role="note"]');
    if (note) {
      note.hidden = v.note === null;
      setText(note.querySelector('.t'), v.note?.text ?? '');
    }
    setText(li.querySelector('[data-role="basis"]'), v.basis);
  }

  // ---- The map (optional, lazy) ------------------------------------------------------------------------------------
  const mapPane = $('map-pane');
  const mapStatus = $('map-status');
  const peek = $('peek');
  const peekHint = $('peek-hint');
  const viewSwitch = $('view-switch');
  const btnMap = $('view-map');
  const btnList = $('view-list');

  const setView = (next: 'map' | 'list'): void => {
    view = next;
    split.dataset['view'] = next;
    explore.dataset['view'] = next;
    remember();
    btnMap?.setAttribute('aria-pressed', String(next === 'map'));
    btnList?.setAttribute('aria-pressed', String(next === 'list'));
    if (next === 'map') {
      map?.invalidate();
      if (map === null) void startMap();
    }
  };

  // Coming back from a place page (Back, or a reload) returns to the same view: the chosen place, Map or List and where the map was
  // looking. It is kept ONLY in this tab's history entry (history.state), so nothing is stored anywhere and nothing identifies anyone.
  interface Remembered { selected: string | null; view: 'map' | 'list'; map: { lng: number; lat: number; zoom: number } | null }
  const remembered = (): Remembered | null => {
    const s = history.state as Partial<Remembered> | null;
    return s && (s.view === 'map' || s.view === 'list') ? { selected: typeof s.selected === 'string' ? s.selected : null, view: s.view, map: s.map ?? null } : null;
  };
  let chosen: string | null = remembered()?.selected ?? null; // kept from the entry we came back to, until the visitor chooses something else
  const remember = (): void => {
    try {
      history.replaceState({ selected: chosen, view, map: map ? map.getView() : (remembered()?.map ?? null) } satisfies Remembered, '');
    } catch {
      /* a browser that refuses is fine: the page simply opens fresh */
    }
  };

  const closePeek = (): void => {
    if (!peek) return;
    peek.replaceChildren();
    peek.hidden = true;
    if (peekHint) peekHint.hidden = false;
  };
  // A preview of the chosen place sits in a slot reserved for it, so choosing a pin moves nothing else on the page.
  const showPeek = (li: HTMLElement): void => {
    if (!peek) return;
    const clone = li.cloneNode(true) as HTMLElement;
    clone.removeAttribute('data-rev');
    clone.classList.remove('selected');
    clone.hidden = false;
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'linklike small';
    close.textContent = 'Close preview';
    close.addEventListener('click', () => select(null, false));
    clone.append(close);
    peek.replaceChildren(clone);
    peek.hidden = false;
    if (peekHint) peekHint.hidden = true;
  };

  const select = (id: string | null, fromMap: boolean): void => {
    for (const [k, li] of cards) {
      const on = k === id;
      li.classList.toggle('selected', on);
      const link = li.querySelector('h2 a');
      if (on) link?.setAttribute('aria-current', 'true');
      else link?.removeAttribute('aria-current');
    }
    map?.select(id);
    chosen = id;
    remember();
    if (!id) {
      closePeek();
      return;
    }
    const li = cards.get(id);
    if (!li) return;
    if (fromMap) {
      showPeek(li);
      if (view === 'map' && !(split.dataset['view'] === 'map' && window.matchMedia('(max-width: 63.9375rem)').matches)) li.scrollIntoView({ block: 'nearest' });
    }
  };

  /** The map's own buttons (zoom, frame everything, hills) are ordinary buttons in the page, the same on every renderer. */
  function wireTools(api: MapApi): void {
    $('map-zoom-in')?.addEventListener('click', () => api.zoomBy(1));
    $('map-zoom-out')?.addEventListener('click', () => api.zoomBy(-1));
    $('map-fit')?.addEventListener('click', () => api.fit());
    const hills = $('map-hills');
    if (hills) {
      hills.hidden = !api.hillsAvailable;
      hills.addEventListener('click', () => {
        const on = api.setHills(hills.getAttribute('aria-pressed') !== 'true');
        hills.setAttribute('aria-pressed', String(on));
        hills.setAttribute('aria-label', on ? 'Hide hills' : 'Show hills');
        hills.title = on ? 'Hide hills' : 'Show hills';
      });
    }
  }

  const webglAvailable = (): boolean => {
    try {
      const c = document.createElement('canvas');
      return c.getContext('webgl2') !== null || c.getContext('webgl') !== null;
    } catch {
      return false;
    }
  };

  let mapStarted = false;
  async function startMap(): Promise<void> {
    if (!mapPane || mapStarted) return;
    mapStarted = true;
    try {
      if (!window.SensoryMap) {
        // The vector map needs WebGL; where a device cannot give it, the raster map (Leaflet) does the same job.
        const gl = mapPane.dataset['engine'] === 'gl' && webglAvailable();
        await new Promise<void>((resolve, reject) => {
          const link = document.createElement('link');
          link.rel = 'stylesheet';
          link.href = gl ? '/assets/vendor/maplibre/maplibre-gl.css' : '/assets/vendor/leaflet/leaflet.css';
          document.head.append(link);
          const script = document.createElement('script');
          script.src = gl ? '/assets/js/map-gl.js' : '/assets/js/map.js';
          script.onload = () => resolve();
          script.onerror = () => reject(new Error('map script'));
          document.head.append(script);
        });
      }
      const container = $('map');
      const api = window.SensoryMap;
      if (!container || !api) throw new Error('map unavailable');
      const mode = mapPane.dataset['mode'] === 'maptiler' ? 'maptiler' : 'mock';
      const bounds = (mapPane.dataset['bounds'] ?? '').split(',').map(Number) as [number, number, number, number];
      map = api.create(container, {
        mode,
        key: mapPane.dataset['key'] ?? '',
        style: mapPane.dataset['style'] ?? 'outdoor-v4',
        bounds,
        onSelect: (id) => select(id, true),
        onTileProblem: (problem) => {
          if (!mapStatus) return;
          mapStatus.hidden = !problem;
          mapStatus.replaceChildren();
          if (!problem) return;
          const p = document.createElement('span');
          p.textContent = `${TILES_DOWN} `;
          const retry = document.createElement('button');
          retry.type = 'button';
          retry.className = 'linklike';
          retry.textContent = 'Try again';
          retry.addEventListener('click', () => map?.retryTiles());
          mapStatus.append(p, retry);
        },
      });
      wireTools(map);
      if (data) syncMap();
      map.invalidate();
      const back = remembered();
      if (back?.map) map.setView(back.map); // returning from a place page: look where it was looking
      let moveTimer: number | undefined;
      map.onMoved(() => {
        window.clearTimeout(moveTimer);
        moveTimer = window.setTimeout(remember, 300);
      });
    } catch {
      mapStarted = false;
      map = null;
      if (mapStatus) {
        mapStatus.hidden = false;
        mapStatus.replaceChildren();
        const p = document.createElement('span');
        p.textContent = `${MAP_DOWN} `;
        const retry = document.createElement('button');
        retry.type = 'button';
        retry.className = 'linklike';
        retry.textContent = 'Try again';
        retry.addEventListener('click', () => {
          mapStatus.hidden = true;
          setView('map'); // starts the map again
        });
        mapStatus.append(p, retry);
      }
      setView('list'); // the list is always a complete alternative
    }
  }

  const shownIds = (): Set<string> => new Set(originalOrder.filter((li) => !li.hidden).map((li) => li.dataset['id'] as string));
  function syncMap(): void {
    if (!map || !data) return;
    map.setPlaces(data.map((c) => ({ id: c.id, name: c.name, kind: LOCATION_CATEGORY_LABELS[c.category], category: c.category, latitude: c.latitude, longitude: c.longitude })));
    map.show(shownIds());
  }

  // ---- Applying a filter: compute everything first, then touch the page once -------------------------------------
  const run = (): void => {
    if (!data || failed) return;
    try {
      const state = readState();
      const choices = activeChoices(state);
      const searching = state.query.trim() !== '';
      const result = applyFilters(data, state); // only cards that are on the page are in `data`
      const byId = new Map(data.map((c) => [c.id, c]));
      const shown = new Set(result.matches.map((c) => c.id));
      const message = choices > 0 || searching
        ? `${result.matches.length === 0 ? 'No places match' : plural(result.matches.length, 'place matches', 'places match')}.${result.insufficient.length > 0 ? ` ${plural(result.insufficient.length, 'place has', 'places have')} too little information to compare.` : ''}`
        : plural(result.matches.length, 'place', 'places');
      const insufficientItems = result.insufficient.map((c) => {
        const li = document.createElement('li');
        const a = document.createElement('a');
        a.href = `/locations/${c.id}`;
        a.textContent = c.name;
        li.append(a);
        return li;
      });
      const ordered = result.matches.flatMap((c) => cards.get(c.id) ?? []);

      // Commit. Anything that throws from here on is handled by recover() in the catch below.
      for (const [id, li] of cards) li.hidden = !shown.has(id); // places missing from the read model stay hidden
      for (const c of result.matches) {
        const li = cards.get(c.id);
        const card = byId.get(c.id);
        if (li && card) describeCard(li, card, state);
      }
      list.append(...ordered); // reorder by moving existing nodes
      noMatch.hidden = result.matches.length > 0;
      insufficientList.replaceChildren(...insufficientItems);
      insufficient.hidden = result.insufficient.length === 0;
      insufficientSummary.textContent = `${plural(result.insufficient.length, 'place has', 'places have')} too little information for these choices`;
      const badge = $('prefs-count');
      if (badge) {
        badge.hidden = choices === 0;
        badge.textContent = String(choices);
        badge.setAttribute('aria-label', `${plural(choices, 'choice', 'choices')} chosen`);
      }
      const clear = $('clear-filters');
      if (clear) clear.hidden = choices === 0 && !searching;
      count.textContent = message;
      const done = $('prefs-done');
      if (done) done.textContent = result.matches.length === 0 ? 'No places match' : `Show ${plural(result.matches.length, 'place', 'places')}`;
      map?.show(shown);
      closePeek();
    } catch {
      recover(STOPPED);
    }
  };

  const schedule = (): void => {
    window.clearTimeout(timer);
    timer = window.setTimeout(run, 200); // also keeps the live-region announcement from firing on every keystroke
  };

  form.addEventListener('input', schedule);
  form.addEventListener('change', schedule);
  form.addEventListener('submit', (e) => e.preventDefault());
  $('clear-filters')?.addEventListener('click', () => {
    form.reset();
    run();
  });

  const prefsToggle = $('prefs-toggle');
  const prefs = $('prefs');
  prefsToggle?.addEventListener('click', () => {
    if (!prefs) return;
    const open = prefs.hidden;
    prefs.hidden = !open;
    prefsToggle.setAttribute('aria-expanded', String(open));
  });
  $('prefs-done')?.addEventListener('click', () => {
    if (prefs) prefs.hidden = true;
    prefsToggle?.setAttribute('aria-expanded', 'false');
    prefsToggle?.focus();
  });
  btnMap?.addEventListener('click', () => setView('map'));
  btnList?.addEventListener('click', () => setView('list'));
  list.addEventListener('mouseover', (e) => map?.hot((e.target as HTMLElement).closest<HTMLElement>('li.place')?.dataset['id'] ?? null));
  list.addEventListener('mouseleave', () => map?.hot(null));
  list.addEventListener('focusin', (e) => map?.hot((e.target as HTMLElement).closest<HTMLElement>('li.place')?.dataset['id'] ?? null));
  list.addEventListener('focusout', () => map?.hot(null));

  // ---- The page may be older than the data (SM-002) --------------------------------------------------------------
  const announceDrift = (r: Reconciliation): void => {
    if (r.inSync) {
      staleNotice.hidden = true;
      staleNotice.replaceChildren();
      return;
    }
    const parts: string[] = [];
    if (r.withdrawn.length > 0) parts.push(`${plural(r.withdrawn.length, 'place is', 'places are')} no longer listed and ${r.withdrawn.length === 1 ? 'has' : 'have'} been hidden`);
    if (r.added.length > 0) parts.push(`${plural(r.added.length, 'new place has', 'new places have')} been added`);
    if (r.changed.length > 0) parts.push(`${plural(r.changed.length, 'place has', 'places have')} new information`);
    const text = document.createElement('p');
    text.textContent = `The list of places has changed since this page loaded: ${parts.join('; ')}. Refresh to see the latest list.`;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn secondary';
    button.textContent = 'Refresh the list';
    button.addEventListener('click', () => window.location.reload());
    staleNotice.replaceChildren(text, button);
    staleNotice.hidden = false;
  };

  const load = async (): Promise<void> => {
    try {
      const res = await fetch('/api/v1/locations', { headers: { accept: 'application/json' } });
      if (!res.ok) throw new Error('bad status');
      const checked = validateListPayload(await res.json());
      if (!checked.ok) throw new Error('bad shape');
      const rendered = originalOrder.map((li) => ({ id: li.dataset['id'] as string, rev: li.dataset['rev'] ?? '' }));
      const r = reconcile(rendered, checked.cards);
      data = r.usable.map(hydrate);
      announceDrift(r);
      run(); // apply anything the browser restored into the form on back/forward
      if (map) syncMap();
      const back = remembered();
      if (back?.selected && cards.has(back.selected)) select(back.selected, true); // coming back from a place page: the same place is chosen
    } catch {
      recover(UNAVAILABLE);
    }
  };

  // ---- Start: open straight into the map when there is one, otherwise the list --------------------------------------
  const back = remembered();
  if (mapPane) {
    void viewSwitch; // the switch is part of the server-rendered page, so nothing is revealed (and nothing shifts) when the script runs
    setView(back?.view ?? 'map');
  }
  void load();
}

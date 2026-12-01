// Search and filters (progressive enhancement). The server renders every place; this script fetches the same read
// model from the API, runs the shared (unit-tested) filter logic and only shows, hides and reorders the EXISTING cards
// with DOM APIs. No query parameters, no storage, nothing is sent anywhere: filter state lives in memory only.
import type { LocationCard } from '../../../../packages/shared/src/aggregation.ts';
import { applyFilters, EMPTY_FILTER } from '../../../../packages/shared/src/filtering.ts';
import type { FilterState, FilterTime } from '../../../../packages/shared/src/filtering.ts';
import { CATEGORY_IDS, FACILITY_IDS, LOCATION_CATEGORIES, RATING_VALUES, TIME_BANDS } from '../../../../packages/shared/src/framework.ts';
import type { CategoryId, FacilityId, LocationCategory, Rating } from '../../../../packages/shared/src/framework.ts';

const form = document.getElementById('filters');
const list = document.getElementById('results');
const count = document.getElementById('result-count');
const noMatch = document.getElementById('no-match');
const insufficient = document.getElementById('insufficient');
const insufficientSummary = document.getElementById('insufficient-summary');
const insufficientList = document.getElementById('insufficient-list');
const errorBox = document.getElementById('filter-error');

if (form instanceof HTMLFormElement && list && count && noMatch && insufficient && insufficientSummary && insufficientList && errorBox) {
  const cards = new Map<string, HTMLElement>();
  for (const li of Array.from(list.children)) if (li instanceof HTMLElement && li.dataset['id']) cards.set(li.dataset['id'], li);
  const total = cards.size;
  let data: LocationCard[] | null = null;
  let timer: number | undefined;

  const values = (name: string): string[] => Array.from(form.querySelectorAll<HTMLInputElement>(`input[name="${name}"]:checked`)).map((i) => i.value);
  const field = (name: string): string => {
    const el = form.elements.namedItem(name);
    // A radio group is a RadioNodeList whose .value is the checked radio's value (or '' when none is checked).
    return el instanceof RadioNodeList || el instanceof HTMLInputElement || el instanceof HTMLSelectElement ? el.value : '';
  };

  function readState(): FilterState {
    const ratings: Partial<Record<CategoryId, Rating[]>> = {};
    for (const id of CATEGORY_IDS) {
      const chosen = values(`r-${id}`).map(Number).filter((n): n is Rating => (RATING_VALUES as readonly number[]).includes(n));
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
      sort: field('sort') === 'za' ? 'za' : 'az',
    };
  }

  const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

  const run = (): void => {
    if (!data) return;
    const state = readState();
    const filtered =
      state.query.trim() !== '' || state.categories.length > 0 || Object.keys(state.ratings).length > 0 || state.time !== null || state.source !== 'auto' || Object.keys(state.facilities).length > 0;
    const result = applyFilters(data, state);
    const shown = new Set(result.matches.map((c) => c.id));
    for (const [id, li] of cards) li.hidden = !shown.has(id);
    list.append(...result.matches.flatMap((c) => cards.get(c.id) ?? [])); // reorder by moving existing nodes
    noMatch.hidden = result.matches.length > 0;

    insufficientList.replaceChildren(
      ...result.insufficient.map((c) => {
        const li = document.createElement('li');
        const a = document.createElement('a');
        a.href = `/locations/${c.id}`;
        a.textContent = c.name;
        li.append(a);
        return li;
      }),
    );
    insufficient.hidden = result.insufficient.length === 0;
    insufficientSummary.textContent = `${plural(result.insufficient.length, 'place has', 'places have')} too little information for these choices`;

    count.textContent = filtered
      ? `${result.matches.length === 0 ? 'No places match' : plural(result.matches.length, 'place matches', 'places match')}.${result.insufficient.length > 0 ? ` ${plural(result.insufficient.length, 'place has', 'places have')} too little information to compare.` : ''}`
      : plural(total, 'place', 'places');
  };

  const schedule = (): void => {
    window.clearTimeout(timer);
    timer = window.setTimeout(run, 200); // also keeps the live-region announcement from firing on every keystroke
  };

  form.addEventListener('input', schedule);
  form.addEventListener('change', schedule);
  form.addEventListener('submit', (e) => e.preventDefault());
  document.getElementById('clear-filters')?.addEventListener('click', () => {
    form.reset();
    run();
  });

  const load = async (): Promise<void> => {
    try {
      const res = await fetch('/api/v1/locations', { headers: { accept: 'application/json' } });
      if (!res.ok) throw new Error('bad status');
      const body = (await res.json()) as { data?: { locations?: LocationCard[] } };
      if (!Array.isArray(body.data?.locations)) throw new Error('bad shape');
      data = body.data.locations;
      run(); // apply anything the browser restored into the form on back/forward
    } catch {
      // The complete server-rendered list stays; only filtering is unavailable.
      for (const el of Array.from(form.querySelectorAll<HTMLElement>('input, select, button'))) (el as HTMLInputElement).disabled = true;
      errorBox.hidden = false;
      errorBox.textContent = 'Filtering is unavailable right now. The full list of places is still shown below.';
    }
  };
  void load();
}

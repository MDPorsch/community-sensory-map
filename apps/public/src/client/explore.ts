// Search and filters (progressive enhancement). The server renders every place; this script fetches the same read
// model from the API, validates it, reconciles it with the cards that are actually on the page, runs the shared
// (unit-tested) filter logic and only shows, hides, reorders and re-describes the EXISTING cards with DOM APIs.
// No query parameters, no storage, nothing is sent anywhere: filter state lives in memory only.
//
// Failure model (review findings SM-001..003): every step that can fail happens BEFORE the page is touched (pure
// validate -> reconcile -> filter -> describe), and the one step that touches the page is wrapped so that any failure
// puts the complete server-rendered list back exactly as it arrived (order, text, count, visibility) and turns
// filtering off. The visitor is never left with a half-filtered list or numbers that do not match the cards.
import type { LocationCard } from '../../../../packages/shared/src/aggregation.ts';
import { cardEvidenceView } from '../../../../packages/shared/src/card-view.ts';
import { applyFilters, EMPTY_FILTER } from '../../../../packages/shared/src/filtering.ts';
import type { FilterState, FilterTime } from '../../../../packages/shared/src/filtering.ts';
import { CATEGORY_IDS, FACILITY_IDS, LOCATION_CATEGORIES, RATING_VALUES, TIME_BANDS } from '../../../../packages/shared/src/framework.ts';
import type { CategoryId, FacilityId, LocationCategory, Rating } from '../../../../packages/shared/src/framework.ts';
import { reconcile, validateLocationsPayload } from '../../../../packages/shared/src/snapshot.ts';
import type { Reconciliation } from '../../../../packages/shared/src/snapshot.ts';

const form = document.getElementById('filters');
const list = document.getElementById('results');
const count = document.getElementById('result-count');
const noMatch = document.getElementById('no-match');
const insufficient = document.getElementById('insufficient');
const insufficientSummary = document.getElementById('insufficient-summary');
const insufficientList = document.getElementById('insufficient-list');
const errorBox = document.getElementById('filter-error');
const staleNotice = document.getElementById('stale-notice');

const UNAVAILABLE = 'Filtering is unavailable right now. The full list of places is still shown below.';
const STOPPED = 'Filtering stopped working, so the full list of places is shown again below.';

if (
  form instanceof HTMLFormElement && list && count && noMatch && insufficient && insufficientSummary && insufficientList && errorBox && staleNotice
) {
  // ---- What the server rendered: captured once, restored in full if anything goes wrong ----------------------------
  const originalOrder: HTMLElement[] = Array.from(list.children).filter((el): el is HTMLElement => el instanceof HTMLElement && !!el.dataset['id']);
  const cards = new Map<string, HTMLElement>(originalOrder.map((li) => [li.dataset['id'] as string, li]));
  const originalCount = count.textContent ?? '';
  const originalText = new Map<HTMLElement, string>();
  const originalState = new Map<HTMLElement, { hidden: boolean; data: Record<string, string> }>();
  const keepText = (el: HTMLElement | null): void => {
    if (el) originalText.set(el, el.textContent ?? '');
  };
  for (const li of originalOrder) {
    originalState.set(li, { hidden: li.hasAttribute('hidden'), data: { source: li.dataset['source'] ?? '', band: li.dataset['band'] ?? '', filtered: li.dataset['filtered'] ?? 'false' } });
    keepText(li.querySelector<HTMLElement>('[data-role="basis"]'));
    for (const dd of Array.from(li.querySelectorAll<HTMLElement>('[data-dim]'))) keepText(dd);
    const dl = li.querySelector<HTMLElement>('[data-role="dimensions"]');
    if (dl) originalState.set(dl, { hidden: dl.hasAttribute('hidden'), data: {} });
  }

  let data: LocationCard[] | null = null;
  let timer: number | undefined;
  let failed = false;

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
    for (const [el, state] of originalState) {
      attempt(() => {
        el.hidden = state.hidden;
        for (const [k, v] of Object.entries(state.data)) el.dataset[k] = v;
      });
    }
    for (const [el, text] of originalText) attempt(() => (el.textContent = text));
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
    attempt(() => form.reset());
    attempt(() => {
      for (const el of Array.from(form.querySelectorAll<HTMLElement>('input, select, button'))) (el as HTMLInputElement).disabled = true;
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
  const setText = (el: Element | null, text: string): void => {
    if (el && el.textContent !== text) el.textContent = text;
  };

  /** Re-describe one card from the read model for the chosen source and time of day (SM-001). */
  function describeCard(li: HTMLElement, card: LocationCard, state: FilterState): void {
    const view = cardEvidenceView(card, { source: state.source, time: state.time });
    li.dataset['source'] = view.source;
    li.dataset['band'] = view.band ?? '';
    li.dataset['filtered'] = String(view.filtered);
    setText(li.querySelector('[data-role="basis"]'), view.basis);
    for (const d of view.dimensions) setText(li.querySelector(`[data-dim="${d.id}"]`), d.text);
    const dl = li.querySelector<HTMLElement>('[data-role="dimensions"]');
    if (dl) dl.hidden = view.observations === 0;
  }

  // ---- Applying a filter: compute everything first, then touch the page once -------------------------------------
  const run = (): void => {
    if (!data || failed) return;
    try {
      const state = readState();
      const filtered =
        state.query.trim() !== '' || state.categories.length > 0 || Object.keys(state.ratings).length > 0 || state.time !== null || state.source !== 'auto' || Object.keys(state.facilities).length > 0;
      const result = applyFilters(data, state); // only cards that are on the page are in `data`
      const byId = new Map(data.map((c) => [c.id, c]));
      const shown = new Set(result.matches.map((c) => c.id));
      const message = filtered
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
      count.textContent = message;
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
  document.getElementById('clear-filters')?.addEventListener('click', () => {
    form.reset();
    run();
  });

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
      const checked = validateLocationsPayload(await res.json());
      if (!checked.ok) throw new Error('bad shape');
      const rendered = originalOrder.map((li) => ({ id: li.dataset['id'] as string, rev: li.dataset['rev'] ?? '' }));
      const r = reconcile(rendered, checked.cards);
      data = r.usable;
      announceDrift(r);
      run(); // apply anything the browser restored into the form on back/forward
    } catch {
      recover(UNAVAILABLE);
    }
  };
  void load();
}

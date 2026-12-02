// Staff interface behaviour (progressive enhancement of server-rendered pages). Forms are described in the markup:
//   <form data-api="/api/v1/..." data-method="POST|PATCH|PUT" data-next="/path" data-done="key">
// Controls carry their JSON path in `name` ("ratings.sound_level"), and optionally data-kind="int|bool" and data-empty="null|omit".
// Success goes to data-next (with ?done=key for the confirmation message), 409 explains the page is out of date, 4xx shows
// plain field messages next to the fields. Nothing here builds HTML from data: messages are set with textContent.

export {};

type Json = string | number | boolean | null | Json[] | { [k: string]: Json };

type Container = Record<string, unknown>;

/** "a.b.0" builds { a: { b: [value] } }: a numeric part makes an array. */
function setPath(target: Record<string, Json>, path: string, value: Json): void {
  const parts = path.split('.');
  let node: Container = target;
  parts.slice(0, -1).forEach((part, i) => {
    const next = node[part];
    if (typeof next !== 'object' || next === null) node[part] = /^\d+$/.test(parts[i + 1] ?? '') ? [] : {};
    node = node[part] as Container;
  });
  node[parts[parts.length - 1] as string] = value;
}

/** A position with both parts empty means "no position": null, not an object of nulls. */
function tidyCoordinates(node: Json): void {
  if (typeof node !== 'object' || node === null) return;
  for (const [k, v] of Object.entries(node)) {
    if (k === 'coordinates' && typeof v === 'object' && v !== null && !Array.isArray(v) && Object.values(v).every((x) => x === null)) (node as Record<string, Json>)[k] = null;
    else tidyCoordinates(v);
  }
}

function readControl(el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement): { has: boolean; value: Json } {
  if (el.disabled || !el.name) return { has: false, value: null };
  if (el.dataset['kind'] === 'bool') return { has: true, value: el instanceof HTMLInputElement && el.type === 'checkbox' ? el.checked : el.value === 'true' };
  if (el instanceof HTMLInputElement && (el.type === 'radio' || el.type === 'checkbox') && !el.checked) return { has: false, value: null };
  const raw = el.value;
  if (raw.trim() === '') {
    const empty = el.dataset['empty'];
    if (empty === 'omit') return { has: false, value: null };
    if (empty === 'null' || el.dataset['kind'] === 'int') return { has: true, value: null };
    return { has: true, value: '' };
  }
  if (el.dataset['kind'] === 'int' || el.dataset['kind'] === 'float') {
    const n = Number(raw);
    return { has: true, value: Number.isFinite(n) ? n : raw };
  }
  return { has: true, value: raw };
}

function collect(form: HTMLFormElement): Record<string, Json> {
  const body: Record<string, Json> = {};
  // A radio group with nothing chosen must still send its (nullable) default: handled by an explicit checked "not assessed" radio.
  for (const el of Array.from(form.elements)) {
    if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement)) continue;
    const r = readControl(el);
    if (r.has) setPath(body, el.name, r.value);
  }
  tidyCoordinates(body);
  // Objects the API expects even when nothing was entered (for example per-category notes), named in data-ensure="a b".
  for (const name of (form.dataset['ensure'] ?? '').split(' ').filter(Boolean)) if (body[name] === undefined) body[name] = {};
  return body;
}

function clearErrors(form: HTMLFormElement): void {
  for (const e of Array.from(form.querySelectorAll<HTMLElement>('[data-error-for]'))) {
    e.hidden = true;
    e.textContent = '';
  }
  for (const c of Array.from(form.querySelectorAll('[aria-invalid="true"]'))) c.removeAttribute('aria-invalid');
}

function showStatus(form: HTMLFormElement, message: string, kind: 'info' | 'error'): void {
  const s = form.querySelector<HTMLElement>('.form-status');
  if (!s) return;
  s.textContent = message;
  s.hidden = message === '';
  s.dataset['kind'] = kind;
  if (kind === 'error' && message) s.focus();
}

function showFieldErrors(form: HTMLFormElement, fields: Record<string, string>): string | null {
  let first: HTMLElement | null = null;
  const unplaced: string[] = [];
  for (const [path, message] of Object.entries(fields)) {
    // exact path, then the nearest parent ("ratings" for "ratings.sound_level")
    let key = path;
    let slot: HTMLElement | null = null;
    while (key && !slot) {
      slot = form.querySelector<HTMLElement>(`[data-error-for="${CSS.escape(key)}"]`);
      if (!slot) key = key.includes('.') ? key.slice(0, key.lastIndexOf('.')) : '';
    }
    if (!slot) {
      unplaced.push(message);
      continue;
    }
    slot.textContent = message;
    slot.hidden = false;
    const field = form.querySelector<HTMLElement>(`[name="${CSS.escape(path)}"]`);
    field?.setAttribute('aria-invalid', 'true');
    first ??= field ?? slot;
  }
  first?.scrollIntoView({ block: 'center' });
  if (first instanceof HTMLElement && 'focus' in first) first.focus({ preventScroll: true });
  if (Object.keys(fields).length === 0) return null;
  return unplaced.length > 0 ? `Some answers need another look. ${unplaced.join(' ')}` : 'Some answers need another look. They are marked below.';
}

async function submit(form: HTMLFormElement, button: HTMLButtonElement | null): Promise<void> {
  const api = form.dataset['api'];
  if (!api) return;
  clearErrors(form);
  showStatus(form, 'Saving...', 'info');
  if (button) button.disabled = true;
  try {
    const res = await fetch(api, {
      method: form.dataset['method'] ?? 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(collect(form)),
      credentials: 'same-origin',
    });
    const text = await res.text();
    let json: { data?: Record<string, Json>; error?: { code?: string; message?: string; fields?: Record<string, string> } } = {};
    try {
      json = JSON.parse(text) as typeof json;
    } catch {
      /* not JSON */
    }
    if (res.ok) {
      const next = form.dataset['next'] ?? '';
      // {id} is the place that now exists when the action produced one (a suggestion becoming a draft), else the record itself
      const id = typeof json.data?.['location_id'] === 'string' ? json.data['location_id'] : typeof json.data?.['id'] === 'string' ? json.data['id'] : '';
      const done = form.dataset['done'] ?? 'saved';
      const target = next.replace('{id}', id) || window.location.pathname;
      window.location.assign(`${target}${target.includes('?') ? '&' : '?'}done=${encodeURIComponent(done)}`);
      return;
    }
    if (res.status === 401) {
      showStatus(form, 'You have been signed out. Reload the page to sign in again.', 'error');
    } else if (res.status === 409) {
      showStatus(form, json.error?.message ?? 'Someone else changed this while you were looking. Reload the page to see the latest.', 'error');
      const reload = form.querySelector<HTMLElement>('.reload');
      if (reload) reload.hidden = false;
    } else {
      const fieldNote = json.error?.fields ? showFieldErrors(form, json.error.fields) : null;
      showStatus(form, fieldNote ?? json.error?.message ?? 'That did not work. Please try again.', 'error');
    }
  } catch {
    showStatus(form, 'We could not reach the server. Check your connection and try again.', 'error');
  } finally {
    if (button) button.disabled = false;
  }
}

for (const form of Array.from(document.querySelectorAll<HTMLFormElement>('form[data-api]'))) {
  form.noValidate = true; // the server explains problems in plain words; browser bubbles are not used
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const submitter = e.submitter instanceof HTMLButtonElement ? e.submitter : null;
    void submit(form, submitter);
  });
}

// Buttons wait (see admin.css) until the handlers above are attached; before that a click would only reload the page.
document.documentElement.classList.add('admin-ready');

for (const b of Array.from(document.querySelectorAll<HTMLElement>('.reload'))) b.addEventListener('click', () => window.location.reload());

// Weather matters only for visits that were not wholly indoors.
for (const group of Array.from(document.querySelectorAll<HTMLElement>('[data-weather-when]'))) {
  const form = group.closest('form');
  const sync = (): void => {
    const picked = form?.querySelector<HTMLInputElement>('input[name="environment"]:checked')?.value;
    group.hidden = picked === 'indoor' || picked === undefined;
  };
  form?.addEventListener('change', sync);
  sync();
}

// "Checked on" dates default to today the moment a facility answer is changed.
for (const row of Array.from(document.querySelectorAll<HTMLElement>('[data-checked-row]'))) {
  const date = row.querySelector<HTMLInputElement>('input[type="date"]');
  const today = row.dataset['today'] ?? '';
  for (const r of Array.from(row.querySelectorAll<HTMLInputElement>('input[type="radio"]'))) {
    r.addEventListener('change', () => {
      if (date && date.value === '' && r.value !== 'unknown') date.value = today;
    });
  }
}

// Confirm panels: the dangerous button only appears after the first, explicit step. Plain buttons, no dialog.
for (const trigger of Array.from(document.querySelectorAll<HTMLButtonElement>('[data-reveal]'))) {
  const target = document.getElementById(trigger.dataset['reveal'] ?? '');
  trigger.addEventListener('click', () => {
    if (!target) return;
    target.hidden = false;
    trigger.hidden = true;
    target.querySelector<HTMLElement>('select, input, textarea, button')?.focus();
  });
}

// A source note box appears once a category has been rated (nothing to explain when it was not assessed).
for (const box of Array.from(document.querySelectorAll<HTMLElement>('[data-note-for]'))) {
  const set = box.closest('fieldset');
  const sync = (): void => {
    const chosen = set?.querySelector<HTMLInputElement>('input[type="radio"]:checked');
    box.hidden = !chosen || chosen.value === '';
  };
  set?.addEventListener('change', sync);
  sync();
}

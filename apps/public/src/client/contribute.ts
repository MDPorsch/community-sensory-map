// Share an experience: a compact form that sends one JSON request. Every question is optional; skipped questions are
// sent as null (never zero). The request carries a fresh idempotency key, so pressing Send twice, or retrying after a
// lost response, can never create two contributions. Nothing is stored in the browser.
const form = document.getElementById('share-form');
const sent = document.getElementById('sent');
const errorBox = document.getElementById('share-error');
const receipt = document.getElementById('receipt');

const MAIN = ['sound_level', 'lighting_level', 'crowd_level', 'exit_refuge'] as const;
const EXTRA = ['sound_predictability', 'lighting_quality', 'smell', 'visual_stimulation'] as const;
const TEST_DOUBLE_TOKEN = 'test-pass';

if (form instanceof HTMLFormElement && sent && errorBox && receipt) {
  const requestId = crypto.randomUUID(); // one per form load: a retry is the same request, not a new contribution
  const send = document.getElementById('send') as HTMLButtonElement | null;
  const otherDate = document.getElementById('other-date');
  let widgetToken = '';

  const checked = (name: string): string => (form.querySelector<HTMLInputElement>(`input[name="${name}"]:checked`)?.value ?? '');
  const rating = (name: string): number | null => {
    const v = checked(name);
    return v === '' ? null : Number(v);
  };

  // The descriptive sentence for the chosen answer, shown under each question.
  const showHelp = (name: string): void => {
    const help = form.querySelector<HTMLElement>(`[data-help="${name}"]`);
    const input = form.querySelector<HTMLInputElement>(`input[name="${name}"]:checked`);
    if (help) help.textContent = input?.dataset['desc'] ?? '';
  };
  form.addEventListener('change', (e) => {
    const t = e.target;
    if (!(t instanceof HTMLInputElement)) return;
    if (t.name === 'when' && otherDate) otherDate.hidden = checked('when') !== 'other';
    showHelp(t.name);
  });

  const fail = (message: string): void => {
    errorBox.textContent = message;
    errorBox.hidden = false;
    if (send) send.disabled = false;
  };

  // Cloudflare Turnstile, only when a real site key is configured. Otherwise a clearly local test double is used.
  const mode = form.dataset['verify'];
  if (mode === 'widget') {
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.onload = () => {
      const ts = (window as unknown as { turnstile?: { render: (el: string, o: Record<string, unknown>) => void } }).turnstile;
      ts?.render('#turnstile', { sitekey: form.dataset['sitekey'] ?? '', action: 'contribute', callback: (token: string) => (widgetToken = token), 'expired-callback': () => (widgetToken = '') });
    };
    script.onerror = () => fail('The check that this is a person could not load. Please try again later.');
    document.head.append(script);
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    void submit();
  });

  const submit = async (): Promise<void> => {
    errorBox.hidden = true;
    const ratings: Record<string, number | null> = {};
    for (const k of MAIN) ratings[k] = rating(k);
    for (const k of EXTRA) ratings[k] = rating(k);
    const weather = (form.querySelector<HTMLInputElement>('#weather')?.value ?? '').trim();
    const detailed = EXTRA.some((k) => ratings[k] !== null) || weather !== '';
    if (![...MAIN, ...EXTRA].some((k) => ratings[k] !== null)) return fail('Choose at least one answer. You can skip the ones you are not sure about.');

    const when = checked('when');
    const visitDate = when === 'yesterday' ? (form.dataset['yesterday'] ?? '') : when === 'other' ? (form.querySelector<HTMLInputElement>('#visit_date')?.value ?? '') : (form.dataset['today'] ?? '');
    if (visitDate === '') return fail('Choose the date of your visit.');
    const token = mode === 'widget' ? widgetToken : TEST_DOUBLE_TOKEN;
    if (token === '') return fail('Please complete the check that this is a person.');

    const common = {
      request_id: requestId,
      visit_date: visitDate,
      time_band: checked('time_band') || 'unknown',
      framework_version: form.dataset['framework'] ?? '',
      general_note: (form.querySelector<HTMLTextAreaElement>('#general_note')?.value ?? '').trim(),
      turnstile_token: token,
      notes: {},
    };
    const body = detailed
      ? { ...common, mode: 'detailed', ratings, facilities: {}, weather, unusual_conditions: '' }
      : { ...common, mode: 'quick', ratings: Object.fromEntries(MAIN.map((k) => [k, ratings[k]])), facilities: {} };

    if (send) send.disabled = true;
    try {
      const res = await fetch(`/api/v1/locations/${form.dataset['location'] ?? ''}/contributions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(body),
      });
      const out = (await res.json().catch(() => ({}))) as { data?: { receipt?: string }; error?: { message?: string; fields?: Record<string, string> } };
      if (res.status === 202 && out.data?.receipt) {
        form.hidden = true;
        receipt.textContent = out.data.receipt;
        sent.hidden = false;
        sent.focus();
        return;
      }
      const fields = out.error?.fields ? Object.values(out.error.fields).join(' ') : '';
      fail(fields || out.error?.message || 'That did not go through. Please try again.');
    } catch {
      fail('We could not reach the site. Check your connection and press Send again; it will not be sent twice.');
    }
  };
}

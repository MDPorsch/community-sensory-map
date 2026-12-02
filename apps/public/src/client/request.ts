// Suggest a place / report a problem: one small form, one JSON request. The request carries a fresh idempotency key, so
// pressing Send twice, or retrying after a lost response, can never create two. Nothing is stored in the browser.
export {};

const form = document.getElementById('request-form');
const sent = document.getElementById('sent');
const errorBox = document.getElementById('request-error');
const receipt = document.getElementById('receipt');
const TEST_DOUBLE_TOKEN = 'test-pass';

if (form instanceof HTMLFormElement && sent && errorBox && receipt) {
  form.classList.add('ready'); // the Send button works from here (see styles.css)
  const requestId = crypto.randomUUID();
  const send = document.getElementById('send') as HTMLButtonElement | null;
  let widgetToken = '';
  let widgetFailed = false; // the check reported that it cannot run: waiting would not help

  const fail = (message: string): void => {
    errorBox.textContent = message;
    errorBox.hidden = false;
    if (send) send.disabled = false;
  };
  const clearErrors = (): void => {
    errorBox.hidden = true;
    for (const e of Array.from(form.querySelectorAll<HTMLElement>('[data-error-for]'))) {
      e.hidden = true;
      e.textContent = '';
    }
    for (const c of Array.from(form.querySelectorAll('[aria-invalid]'))) c.removeAttribute('aria-invalid');
  };
  const value = (name: string): string => {
    const el = form.elements.namedItem(name);
    if (el instanceof RadioNodeList) return el.value;
    return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement ? el.value.trim() : '';
  };

  const mode = form.dataset['verify'];
  if (mode === 'widget') {
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.onload = () => {
      const ts = (window as unknown as { turnstile?: { render: (el: string, o: Record<string, unknown>) => void } }).turnstile;
      ts?.render('#turnstile', {
        sitekey: form.dataset['sitekey'] ?? '',
        action: form.dataset['action'] ?? '',
        // Managed mode decides for itself; "interaction-only" shows nothing at all unless a person is asked to do something,
        // so most people never see the check. It follows the page's light or dark appearance.
        appearance: 'interaction-only',
        theme: 'auto',
        'refresh-expired': 'auto',
        callback: (token: string) => {
          widgetToken = token;
          widgetFailed = false;
        },
        'expired-callback': () => (widgetToken = ''),
        'error-callback': () => {
          widgetToken = '';
          widgetFailed = true;
          fail('The check that this is a person could not run. Please try again, or contact us instead.');
          return true;
        },
        'timeout-callback': () => (widgetToken = ''),
      });
    };
    script.onerror = () => fail('The check that this is a person could not load. Please try again later.');
    document.head.append(script);
  }

  const showFieldErrors = (fields: Record<string, string>): boolean => {
    let first: HTMLElement | null = null;
    for (const [name, message] of Object.entries(fields)) {
      const slot = form.querySelector<HTMLElement>(`[data-error-for="${CSS.escape(name)}"]`);
      if (!slot) continue;
      slot.textContent = message;
      slot.hidden = false;
      const input = form.querySelector<HTMLElement>(`[name="${CSS.escape(name)}"]`);
      input?.setAttribute('aria-invalid', 'true');
      first ??= input ?? slot;
    }
    first?.focus();
    return first !== null;
  };

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    void submit();
  });

  const submit = async (): Promise<void> => {
    clearErrors();
    const kind = form.dataset['kind'];
    // Plain-language checks first, next to the field; the server checks everything again.
    const local: Record<string, string> = {};
    if (kind === 'suggestion') {
      if (value('name').length < 2) local['name'] = 'Enter the name of the place.';
      if (value('address').length < 3) local['address'] = 'Enter an address, or say where it is.';
    } else {
      if (value('field') === '') local['field'] = 'Choose what it is about.';
      if (value('note').length < 3) local['note'] = 'Say what is wrong, in a few words.';
    }
    if (Object.keys(local).length > 0) {
      showFieldErrors(local);
      return fail('Some answers need another look.');
    }
    // The check usually finishes by itself while the person fills the form; if they were quick, give it a few seconds.
    for (let waited = 0; mode === 'widget' && widgetToken === '' && !widgetFailed && waited < 8000; waited += 200) await new Promise((r) => setTimeout(r, 200));
    const token = mode === 'widget' ? widgetToken : TEST_DOUBLE_TOKEN;
    if (token === '' && widgetFailed) return fail('The check that this is a person could not run. Please try again, or contact us instead.');
    if (token === '') return fail('Please complete the check that this is a person. If a box has appeared, tick it, then press Send again.');

    const body = kind === 'suggestion'
      ? { request_id: requestId, name: value('name'), address: value('address'), category: value('category'), note: value('note'), turnstile_token: token }
      : { request_id: requestId, field: value('field'), note: value('note'), turnstile_token: token };

    if (send) send.disabled = true;
    try {
      const res = await fetch(form.dataset['endpoint'] ?? '', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body) });
      const out = (await res.json().catch(() => ({}))) as { data?: { receipt?: string }; error?: { message?: string; fields?: Record<string, string> } };
      if (res.status === 202 && out.data?.receipt) {
        form.hidden = true;
        receipt.textContent = out.data.receipt;
        sent.hidden = false;
        sent.focus();
        return;
      }
      if (out.error?.fields && showFieldErrors(out.error.fields)) return fail('Some answers need another look.');
      fail(out.error?.message || 'That did not go through. Please try again.');
    } catch {
      fail('We could not reach the site. Check your connection and press Send again; it will not be sent twice.');
    }
  };
}

// Turnstile for STAGING only (npm run staging:turnstile -- status | create --yes | rotate --yes | verify). One Managed-mode widget restricted to
// the staging public hostname. The secret key goes straight from Cloudflare into the macOS Keychain and is never printed,
// logged, written to a file or put on a command line; the site key (public by design) goes into the git-ignored staging.env.
// Production has its own widget and its own secret, created separately and never from this command.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { verifyTurnstile } from '../apps/public/src/turnstile.ts';
import { assertAccount, die, refuseUnsafe, setValue, values, wrangler } from './lib/staging-cli.ts';
import { KEYCHAIN, readSecret, saveSecret } from './lib/secret-store.ts';
import { parseWidgets, widgetProblem } from './lib/turnstile-widget.ts';

const NAME = 'sensory-map-staging';
const [command, ...rest] = process.argv.slice(2);
const v = values();
const origin = v['PUBLIC_ORIGIN'] ?? die('Set PUBLIC_ORIGIN in staging.env first.');
const host = new URL(origin).hostname;
if (!host.startsWith('sensory-map-staging.')) die(`Refusing: ${host} is not the staging public hostname.`);

const existing = (): ReturnType<typeof parseWidgets> => {
  const r = wrangler(['turnstile', 'widget', 'list', '--json'], v, { capture: true });
  if (r.status !== 0) die('Could not list Turnstile widgets. Your Wrangler login may lack the Turnstile permission (challenge widgets: read and write).');
  return parseWidgets(r.out);
};

/** Create the staging widget and keep its secret out of everything: private log folder, in-memory only, Keychain over stdin. */
function createWidget(): { sitekey: string } {
  // Wrangler records a command's output in its own log file; here that output holds the secret, so this one command logs to a
  // private temporary folder that is deleted straight afterwards.
  const logs = mkdtempSync(join(tmpdir(), 'turnstile-create-'));
  const made = wrangler(['turnstile', 'widget', 'create', NAME, '--domain', host, '--mode', 'managed', '--region', 'world', '--json'], v, { capture: true, env: { WRANGLER_LOG_PATH: logs } });
  rmSync(logs, { recursive: true, force: true });
  const widget = made.status === 0 ? parseWidgets(made.out).find((x) => x.name === NAME || x.domains.includes(host)) : undefined;
  if (!widget) return die('Cloudflare did not create the widget (output withheld: it may contain a secret).');
  const w = widget as NonNullable<typeof widget>;
  const problem = widgetProblem(w, host);
  if (problem) die(`The widget was created but ${problem}. Fix it in the dashboard or delete it (site key ${w.sitekey}).`);
  if (!w.secret) die(`The widget was created (site key ${w.sitekey}) but no secret key came back. Delete it and try again.`);
  saveSecret(KEYCHAIN.turnstileStaging, w.secret as string);
  if (readSecret(KEYCHAIN.turnstileStaging) !== w.secret) die('The secret could not be stored and read back from the Keychain. Delete the widget and try again.');
  setValue('TURNSTILE_SITE_KEY', w.sitekey);
  return { sitekey: w.sitekey };
}

/** What Cloudflare's live check says about a secret, as error codes only (never the secret, never a log). */
async function siteverifyCodes(secret: string, token: string): Promise<string[]> {
  const form = new FormData();
  form.set('secret', secret);
  form.set('response', token);
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form, signal: AbortSignal.timeout(10_000) });
  return ((await res.json()) as { 'error-codes'?: string[] })['error-codes'] ?? [];
}

if (command === 'status') {
  refuseUnsafe();
  assertAccount(v);
  const w = existing().filter((x) => x.name === NAME);
  process.stdout.write(w.length === 0 ? `No widget named ${NAME} yet.\n` : w.map((x) => `Widget ${x.name}: site key ${x.sitekey}, mode ${x.mode}, hostnames [${x.domains.join(', ')}]\n`).join(''));
  process.stdout.write(`Secret in the Keychain: ${readSecret(KEYCHAIN.turnstileStaging) ? 'yes' : 'no'}\nSite key in staging.env: ${v['TURNSTILE_SITE_KEY'] ? 'yes' : 'no'}\n`);
} else if (command === 'create') {
  refuseUnsafe();
  if (!rest.includes('--yes')) die(`This creates the Turnstile widget ${NAME} for ${host} (free). Add --yes to go ahead.`);
  assertAccount(v);
  if (existing().some((x) => x.name === NAME)) die(`A widget named ${NAME} already exists. Not creating a second one. (Wrangler cannot show its secret again: use \`rotate --yes\` to replace it.)`);
  const { sitekey } = createWidget();
  process.stdout.write(`Created Turnstile widget ${NAME}\n  mode        managed (Cloudflare decides; most people see no challenge)\n  hostname    ${host} (only)\n  site key    ${sitekey}   (public; saved in staging.env)\n  secret key  stored in the macOS Keychain item "${KEYCHAIN.turnstileStaging}"; never shown, never in a file\nNext: \`npm run staging:turnstile -- verify\`.\n`);
} else if (command === 'rotate') {
  // Wrangler has no rotate command, so: delete the widget (its secret stops working at once), create it again with the same settings
  // (new site key, new secret), replace the Keychain item and staging.env, then PROVE the old secret is dead and the new one works.
  refuseUnsafe();
  if (!rest.includes('--yes')) die(`This deletes the staging Turnstile widget ${NAME} (its secret dies at once) and creates a new one. Add --yes.`);
  assertAccount(v);
  const old = readSecret(KEYCHAIN.turnstileStaging);
  const found = existing().filter((x) => x.name === NAME);
  if (found.length === 0) die(`There is no widget named ${NAME} to rotate. Use \`create --yes\`.`);
  for (const w of found) {
    const logs = mkdtempSync(join(tmpdir(), 'turnstile-delete-'));
    const r = wrangler(['turnstile', 'widget', 'delete', w.sitekey, '--skip-confirmation'], v, { capture: true, env: { WRANGLER_LOG_PATH: logs } });
    rmSync(logs, { recursive: true, force: true });
    if (r.status !== 0) die(`Could not delete the old widget (site key ${w.sitekey}). Nothing else was changed.`);
  }
  const { sitekey } = createWidget();
  const fresh = readSecret(KEYCHAIN.turnstileStaging) ?? die('The new secret is not in the Keychain.');
  const line = (ok: boolean, text: string): void => void process.stdout.write(`${ok ? 'PASS' : 'FAIL'}  ${text}\n`);
  let bad = 0;
  const check = (ok: boolean, text: string): void => {
    line(ok, text);
    if (!ok) bad += 1;
  };
  process.stdout.write(`Rotated: new site key ${sitekey} (saved in staging.env); the new secret replaced the Keychain item and was never shown.\n`);
  if (old) {
    // Cloudflare may take a little while to stop honouring a deleted widget's secret: ask every 10 seconds, for up to 10 minutes,
    // and say what it answers (error codes only: they are not secret).
    let seconds = -1;
    let lastCodes = '';
    for (let waited = 0; waited <= 600; waited += 10) {
      const codes = await siteverifyCodes(old, 'not-a-real-token');
      if (codes.join(',') !== lastCodes) {
        lastCodes = codes.join(',');
        process.stdout.write(`      after ${waited}s Cloudflare says: ${lastCodes || '(no error codes)'}\n`);
      }
      if (codes.includes('invalid-input-secret')) {
        seconds = waited;
        break;
      }
      await new Promise((r) => setTimeout(r, 10_000));
    }
    check(seconds >= 0, seconds >= 0 ? `The OLD secret is dead: Cloudflare stopped recognising it ${seconds === 0 ? 'at once' : `after about ${seconds} seconds`}` : 'The OLD secret was still recognised after 10 minutes. Tell the owner.');
  } else process.stdout.write('SKIP  There was no old secret in the Keychain to test.\n');
  check((await siteverifyCodes(fresh, 'not-a-real-token')).includes('invalid-input-response'), 'The NEW secret is live: Cloudflare recognises it');
  check(old === null || old !== fresh, 'The new secret is different from the old one');
  process.exit(bad === 0 ? 0 : 1);
} else if (command === 'verify') {
  refuseUnsafe();
  const secret = readSecret(KEYCHAIN.turnstileStaging) ?? die('No staging Turnstile secret in the Keychain. Run `create --yes` first.');
  const sitekey = v['TURNSTILE_SITE_KEY'] ?? die('No TURNSTILE_SITE_KEY in staging.env.');
  const line = (ok: boolean, text: string): void => void process.stdout.write(`${ok ? 'PASS' : 'FAIL'}  ${text}\n`);
  let bad = 0;
  const check = (ok: boolean, text: string): void => {
    line(ok, text);
    if (!ok) bad += 1;
  };

  // 1. The live service answers, and it knows this secret (the answer to a made-up token is "invalid response", not "invalid secret").
  const direct = async (s: string, token: string): Promise<string[]> => {
    const form = new FormData();
    form.set('secret', s);
    form.set('response', token);
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form, signal: AbortSignal.timeout(10_000) });
    return ((await res.json()) as { 'error-codes'?: string[] })['error-codes'] ?? [];
  };
  check((await direct(secret, 'not-a-real-token')).includes('invalid-input-response'), 'Cloudflare accepts the staging secret (a made-up token is refused as an invalid response, not an invalid secret)');
  check((await direct('wrong-secret', 'not-a-real-token')).includes('invalid-input-secret'), 'Cloudflare refuses a wrong secret');
  const expected = { hostname: host, action: 'suggest' };
  check((await verifyTurnstile('not-a-real-token', { TURNSTILE_SECRET: secret }, 'staging', expected)) === 'failed', 'Our verifier turns a made-up token away (and calls it "failed", not "unavailable")');
  check((await verifyTurnstile('XXXX.DUMMY.TOKEN.XXXX', { TURNSTILE_SECRET: secret }, 'staging', expected)) === 'failed', 'Our verifier does not accept Cloudflare\'s published dummy token on the real staging widget');

  // 2. A REAL challenge: load the widget in a browser as the staging hostname (the page is served from this machine, the
  //    address in the browser is the staging one, so the widget issues a token for it), then verify the token for real.
  const getToken = async (action: string): Promise<{ token: string | null; note: string }> => {
    const browser = await chromium.launch({ headless: !rest.includes('--headed') });
    try {
      const page = await (await browser.newContext()).newPage();
      await page.route(`${origin}/**`, (route) =>
        route.fulfill({ status: 200, contentType: 'text/html', body: `<!doctype html><html lang="en"><body><div id="w"></div><script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" async></script></body></html>` }),
      );
      await page.goto(`${origin}/`);
      await page.waitForFunction(() => 'turnstile' in window, undefined, { timeout: 20_000 });
      await page.evaluate(({ sitekey: k, action: a }) => {
        const w = window as unknown as { turnstile: { render: (el: string, o: Record<string, unknown>) => void }; __t?: string; __e?: string };
        w.turnstile.render('#w', { sitekey: k, action: a, appearance: 'interaction-only', callback: (t: string) => (w.__t = t), 'error-callback': (e: string) => (w.__e = String(e)) });
      }, { sitekey, action });
      // If a challenge is shown (an automated browser may be asked to prove itself), try its checkbox once, as a person would.
      await page.waitForTimeout(8_000);
      if (!(await page.evaluate(() => (window as unknown as { __t?: string }).__t))) await page.frameLocator('iframe[src*="challenges.cloudflare.com"]').locator('input[type="checkbox"], label, body').first().click({ timeout: 5_000 }).catch(() => undefined);
      const result = await page.waitForFunction(() => (window as unknown as { __t?: string; __e?: string }).__t ?? (window as unknown as { __e?: string }).__e, undefined, { timeout: 45_000 }).catch(() => null);
      const t = await page.evaluate(() => (window as unknown as { __t?: string }).__t ?? null);
      const e = await page.evaluate(() => (window as unknown as { __e?: string }).__e ?? null);
      void result;
      return t ? { token: t, note: 'a token was issued without any visible challenge' } : { token: null, note: e ? `the widget reported error ${e}` : 'no token within 45 seconds (an interactive challenge may be needed)' };
    } finally {
      await browser.close();
    }
  };
  const first = await getToken('suggest');
  if (!first.token) {
    process.stdout.write(`SKIP  Real challenge in an automated browser: ${first.note}. Turnstile may treat an automated browser as a bot, which is the point of it. Do this one by hand once staging is deployed (docs/STAGING.md, Turnstile check).\n`);
  } else {
    process.stdout.write(`      ${first.note}\n`);
    check((await verifyTurnstile(first.token, { TURNSTILE_SECRET: secret }, 'staging', expected)) === 'ok', 'A real token for the staging hostname and the "suggest" form is accepted');
    check((await verifyTurnstile(first.token, { TURNSTILE_SECRET: secret }, 'staging', expected)) === 'failed', 'The same token a second time is refused (a token works once)');
    const second = await getToken('suggest');
    check(second.token !== null && (await verifyTurnstile(second.token, { TURNSTILE_SECRET: secret }, 'staging', { hostname: host, action: 'contribute' })) === 'failed', 'A token for the wrong form (action) is refused');
    const third = await getToken('suggest');
    check(third.token !== null && (await verifyTurnstile(third.token, { TURNSTILE_SECRET: secret }, 'staging', { hostname: host.replace('sensory-map-staging.', 'sensory-map.'), action: 'suggest' })) === 'failed', 'A token for the wrong hostname is refused');
  }
  process.stdout.write(bad === 0 ? '\nNothing failed.\n' : `\n${bad} check(s) failed.\n`);
  process.exit(bad === 0 ? 0 : 1);
} else {
  die('Usage: npm run staging:turnstile -- status | create --yes | rotate --yes | verify');
}

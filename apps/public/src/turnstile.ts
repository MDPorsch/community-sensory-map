// Cloudflare Turnstile verification (spec 05). Three modes, chosen by configuration and never by the request:
//  - a secret is configured: verify with Cloudflare's siteverify endpoint (5 second timeout), and require the answer to have
//    been issued for THIS site (hostname) and THIS form (action). The visitor's address is never sent to Cloudflare;
//  - no secret and a LOCAL or TEST environment: a clearly labelled test double that accepts exactly one token, so the
//    whole sharing flow can be tried without any account;
//  - no secret anywhere else (staging, production): refuse. Production can never bypass the check.
export type Verdict = 'ok' | 'failed' | 'unavailable';

export const TEST_DOUBLE_TOKEN = 'test-pass';

export interface Expected {
  hostname: string;
  action: string;
}

export async function verifyTurnstile(token: string, env: Record<string, unknown>, appEnv: string, expected: Expected): Promise<Verdict> {
  const secret = env['TURNSTILE_SECRET'];
  if (typeof secret === 'string' && secret !== '' && secret !== 'OWNER_SUPPLIED') {
    try {
      const form = new FormData();
      form.set('secret', secret);
      form.set('response', token);
      const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form, signal: AbortSignal.timeout(5000) });
      if (!res.ok) return 'unavailable';
      const out = (await res.json()) as { success?: boolean; hostname?: string; action?: string };
      if (out.success !== true) return 'failed';
      // A token solved on another site, or for another form, is not proof of anything here.
      return out.hostname === expected.hostname && out.action === expected.action ? 'ok' : 'failed';
    } catch {
      return 'unavailable';
    }
  }
  if (appEnv === 'local' || appEnv === 'test') return token === TEST_DOUBLE_TOKEN ? 'ok' : 'failed';
  return 'unavailable';
}

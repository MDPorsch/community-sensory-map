// Owner-machine secret storage for staging credentials, in the macOS login Keychain (never in the repository, a shell history, a
// log or a command line). Values travel through standard input and process memory only. On other systems it refuses, rather than
// silently writing a secret to a plain file.
import { spawnSync } from 'node:child_process';

const ACCOUNT = 'sensory-map';

function ensureMac(): void {
  if (process.platform !== 'darwin') throw new Error('Secret storage uses the macOS Keychain; on this system set the secret by hand with `wrangler secret put`.');
}

/** Store (or replace) a secret. The value is sent on stdin, so it never appears in a process listing. */
export function saveSecret(service: string, value: string): void {
  ensureMac();
  if (value === '' || /["\n\r\\]/.test(value)) throw new Error('That value cannot be stored safely.');
  const r = spawnSync('security', ['-i'], { input: `add-generic-password -U -s "${service}" -a "${ACCOUNT}" -w "${value}"\n`, encoding: 'utf8' });
  if (r.status !== 0) throw new Error('The Keychain would not store the secret (is the login keychain unlocked?).');
}

/** Read a secret back, or null when there is none. Never logs. */
export function readSecret(service: string): string | null {
  ensureMac();
  const r = spawnSync('security', ['find-generic-password', '-s', service, '-a', ACCOUNT, '-w'], { encoding: 'utf8' });
  return r.status === 0 ? r.stdout.replace(/\n$/, '') : null;
}

export function deleteSecret(service: string): void {
  ensureMac();
  spawnSync('security', ['delete-generic-password', '-s', service, '-a', ACCOUNT], { encoding: 'utf8' });
}

export const KEYCHAIN = { turnstileStaging: 'sensory-map-staging-turnstile', rateHmacStaging: 'sensory-map-staging-rate-hmac' } as const;

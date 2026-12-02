// Owner-run live checks of the deployed staging site (npm run check:staging). Needs no login and no key; sends a few harmless
// requests (two of them provoke a refusal on purpose). With STAGING_PUBLIC_RESTRICTED=1 it instead checks that the PUBLIC staging address is
// turned away when signed out (controlled tester access); that has to pass before visitor sending may be switched on. Prints PASS or FAIL with a plain reason for each.
import { checkStaging } from './lib/staging-check.ts';

const fail = (m: string): never => {
  process.stderr.write(`${m}\n`);
  process.exit(2);
};
const url = (name: string): string => {
  const v = process.env[name] ?? '';
  if (!/^https:\/\/[a-z0-9.-]+\/?$/i.test(v)) fail(`Set ${name} to the https address of that staging Worker, for example:\n  STAGING_PUBLIC_URL=https://sensory-map-staging.<you>.workers.dev STAGING_ADMIN_URL=https://sensory-map-admin-staging.<you>.workers.dev npm run check:staging`);
  return v;
};
const publicUrl = url('STAGING_PUBLIC_URL');
const adminUrl = process.env['STAGING_ADMIN_URL'] ? url('STAGING_ADMIN_URL') : null; // leave unset while the team area is not deployed yet
if (/(^|\/\/)(www\.)?[^/]*sensory-map\.[a-z0-9-]+\.workers\.dev/i.test(publicUrl) && !/staging/i.test(publicUrl)) fail('That does not look like the staging address. This check is for staging only.');

const probes = await checkStaging({
  publicUrl,
  adminUrl,
  publicRestricted: process.env['STAGING_PUBLIC_RESTRICTED'] === '1',
  fetchImpl: async (u, init) => {
    const r = await fetch(u, { ...init, signal: AbortSignal.timeout(15_000) });
    return { status: r.status, headers: r.headers, text: () => r.text() };
  },
});
for (const p of probes) process.stdout.write(`${p.ok ? 'PASS' : 'FAIL'}  ${p.name}: ${p.detail}\n`);
const bad = probes.filter((p) => !p.ok).length;
process.stdout.write(`\n${bad === 0 ? 'All checks passed.' : `${bad} check${bad === 1 ? '' : 's'} failed. Fix those before inviting anyone.`}\nStill to do by hand: sign in as a real staff member, and complete a Turnstile check in a browser (docs/STAGING.md).\n`);
process.exit(bad === 0 ? 0 : 1);

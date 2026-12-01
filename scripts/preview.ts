// One command, one usable interactive preview (npm run preview): the REAL public Worker AND the REAL admin Worker (wrangler dev,
// local only) over one throw-away local database holding the clearly FICTIONAL fixture places. Sharing is switched on for these
// servers only (the committed configuration keeps every production flag "false"); a placeholder map replaces real tiles, a test
// double replaces Turnstile, and a preview sign-in page (made-up staff, a locally generated key) replaces Cloudflare Access.
// Nothing is deployed, nothing leaves this machine, no account or key is needed. Stop it with Ctrl+C; its database is deleted.
import { buildAssets, startStack } from '../tests/integration/server.ts';
import { TEST_TODAY } from '../tests/fixtures/index.ts';

for (const name of ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_KEY']) {
  if (process.env[name]) {
    process.stderr.write(`Refusing to run: ${name} is set in this shell. Unset it so a local preview can never reach a real account.\n`);
    process.exit(2);
  }
}
const appEnv = process.env['APP_ENV'] as string | undefined;
if (appEnv && appEnv !== 'local' && appEnv !== 'test') {
  process.stderr.write(`Refusing to run: APP_ENV=${appEnv}; the preview is local only.\n`);
  process.exit(2);
}

const pubPort = Number(process.env['PREVIEW_PORT'] ?? '8787');
const adminPort = Number(process.env['PREVIEW_ADMIN_PORT'] ?? String(pubPort + 1));
const days = Math.round((Date.now() - Date.parse(`${TEST_TODAY}T00:00:00Z`)) / 86_400_000);

process.stdout.write('Building and starting the preview (about 20 seconds)...\n');
buildAssets();
const stack = await startStack({ signInPage: true, ports: { pub: pubPort, admin: adminPort }, shiftDays: Math.max(0, days) });
process.stdout.write(`\nSensory Map preview (fictional data, local only)\n\n  Public site:  ${stack.pub.base}\n  Team area:    ${stack.admin.base}\n\n`);
process.stdout.write('Open exactly these addresses (each only accepts requests from its own address, by design; localhost will not work).\n\n');
process.stdout.write('  Public site:  Explore (map and list), Understand (open a place), Share ("Share your experience" on a place: stored as pending)\n');
process.stdout.write('  Team area:    choose a made-up staff member on the sign-in page. Approve what visitors shared, add places, record assessments,\n');
process.stdout.write('                publish, pause sharing, download data. Approving something changes the public site straight away.\n\n');
process.stdout.write('Press Ctrl+C to stop. Everything here is fictional and is deleted when you stop.\n');

const stop = async (): Promise<void> => {
  await stack.stop();
  process.exit(0);
};
process.on('SIGINT', () => void stop());
process.on('SIGTERM', () => void stop());
setInterval(() => undefined, 1 << 30);

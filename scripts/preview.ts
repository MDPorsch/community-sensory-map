// One command, one usable interactive preview (npm run preview): the REAL public Worker (wrangler dev, local only) with
// a throw-away local database holding the clearly FICTIONAL fixture places, sharing switched on for this server only
// (the committed configuration keeps every production flag "false"), a placeholder map instead of real tiles, and a
// test double instead of Turnstile. Nothing is deployed, nothing leaves this machine, no account or key is needed.
// Stop it with Ctrl+C; its database is deleted on exit.
import { buildAssets, startServer } from '../tests/integration/server.ts';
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

const port = Number(process.env['PREVIEW_PORT'] ?? '8787');
const days = Math.round((Date.now() - Date.parse(`${TEST_TODAY}T00:00:00Z`)) / 86_400_000);

process.stdout.write('Building and starting the preview (about 20 seconds)...\n');
buildAssets();
const server = await startServer({ sharing: true, port, shiftDays: Math.max(0, days) });
process.stdout.write(`\nSensory Map preview (fictional data, local only): ${server.base}\n`);
process.stdout.write('Open exactly this address (sharing only accepts requests from it, by design; localhost will not work).\n\n');
process.stdout.write('  Explore:    the map and the list, search, and Preferences\n');
process.stdout.write('  Understand: open any place for what to expect\n');
process.stdout.write('  Share:      "Share your experience" on a place (stored as pending in the local database only)\n\n');
process.stdout.write('Press Ctrl+C to stop. Everything here is fictional and is deleted when you stop.\n');

const stop = async (): Promise<void> => {
  await server.stop();
  process.exit(0);
};
process.on('SIGINT', () => void stop());
process.on('SIGTERM', () => void stop());
setInterval(() => undefined, 1 << 30);

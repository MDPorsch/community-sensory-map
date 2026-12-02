// npm run staging:cpu < tail.jsonl   (or:  npx wrangler tail --env staging --format json | npm run staging:cpu)
// Reads wrangler tail JSON lines on standard input and prints CPU time figures. Reads nothing else, sends nothing anywhere.
import { createInterface } from 'node:readline';
import { summariseTail } from './lib/tail-summary.ts';

const lines: string[] = [];
const rl = createInterface({ input: process.stdin });
rl.on('line', (l) => lines.push(l));
rl.on('close', () => {
  const s = summariseTail(lines);
  if (s.events === 0) {
    process.stdout.write('No JSON events found. Pipe in the output of: npx wrangler tail --env staging --format json\n');
    process.exit(1);
  }
  if (s.withCpu === 0) {
    process.stdout.write(`${s.events} events but none had a CPU-time field. Read CPU time in the Cloudflare dashboard instead: Workers & Pages, the Worker, Metrics.\n`);
    process.exit(1);
  }
  process.stdout.write(`${s.events} events, ${s.withCpu} with CPU time (field "${s.field}", milliseconds assumed)\n  median ${s.p50} ms, 95th percentile ${s.p95} ms, highest ${s.max} ms\n  ${s.overLimit} over the free plan's 10 ms limit; ${s.errors} not "ok"\n`);
  process.exit(0);
});

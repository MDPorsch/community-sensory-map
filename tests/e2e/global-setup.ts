import { HOSTILE_SQL } from '../fixtures/hostile.ts';
import { buildAssets, startServer } from '../integration/server.ts';

/** Starts one real Worker with seeded fictional data; its URL is shared with the test workers via the environment. */
export default async function globalSetup(): Promise<() => Promise<void>> {
  buildAssets();
  const server = await startServer({ extraSql: HOSTILE_SQL });
  process.env['SM_BASE_URL'] = server.base;
  return async () => {
    await server.stop();
  };
}

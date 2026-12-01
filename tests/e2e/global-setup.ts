import { HOSTILE_SQL } from '../fixtures/hostile.ts';
import { buildAssets, startServer, startStack } from '../integration/server.ts';

/**
 * Starts two throw-away setups with seeded fictional data; their URLs are shared with the test workers via the environment:
 *  - the public Worker alone (read-only public tests), and
 *  - the public AND admin Workers over one database (staff tests, which change data and so must not touch the first).
 */
export default async function globalSetup(): Promise<() => Promise<void>> {
  buildAssets();
  // Sharing is switched on for THESE throw-away servers only (the committed configuration keeps every flag "false";
  // tests/integration/intake.test.ts proves the closed default).
  const server = await startServer({ extraSql: HOSTILE_SQL, sharing: true });
  process.env['SM_BASE_URL'] = server.base;
  const stack = await startStack({ signInPage: true });
  process.env['SM_STAFF_PUBLIC_URL'] = stack.pub.base;
  process.env['SM_STAFF_URL'] = stack.admin.base;
  return async () => {
    await stack.stop();
    await server.stop();
  };
}

import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          include: ['tests/unit/**/*.test.ts'],
          environment: 'node',
        },
      },
      {
        test: {
          name: 'integration',
          include: ['tests/integration/**/*.test.ts'],
          environment: 'node',
          pool: 'forks',
          testTimeout: 60_000,
          hookTimeout: 60_000,
        },
      },
    ],
    coverage: {
      provider: 'v8',
      include: ['packages/shared/src/**/*.ts'],
      reporter: ['text-summary', 'text'],
      // Spec 06: >= 85% on shared validation/aggregation logic (a floor, not a claim of quality).
      thresholds: { statements: 85, branches: 85, functions: 85, lines: 85 },
    },
  },
});

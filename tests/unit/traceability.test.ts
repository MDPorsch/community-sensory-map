// Covers the project rule "complete automated tests before marking any requirement as implemented" by testing the
// checker itself with synthetic matrices, then applying it to the REAL REQUIREMENTS_TRACEABILITY.md.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { acceptanceIds, parseMatrix, pathTokens, renderSummary, summarize, validateRows, withSummary, SUMMARY_END, SUMMARY_START } from '../../scripts/lib/traceability.ts';

const root = resolve(import.meta.dirname, '../..');
const exists = (p: string) => existsSync(resolve(root, p));
const row = (id: string, status: string, impl = '—', tests = '—') => `| ${id} | src | does a thing | ${status} | ${impl} | ${tests} |`;
const table = (...rows: string[]) => ['| ID | Source | Requirement | Status | Implementation | Tests |', '|---|---|---|---|---|---|', ...rows].join('\n');
const check = (md: string, present: string[] = []) => validateRows(parseMatrix(md), (p) => present.includes(p));

describe('matrix parsing', () => {
  it('reads six-column rows and ignores headers, separators and other tables', () => {
    const md = `# x\n| a | b |\n|---|---|\n${table(row('AG-01', 'Todo'))}`;
    expect(parseMatrix(md)).toHaveLength(1);
    expect(parseMatrix(md)[0]).toMatchObject({ id: 'AG-01', status: 'Todo' });
  });
  it('extracts only real file paths from backticks', () => {
    expect(pathTokens('`apps/public/src/app.ts`, `/api/v1/config`, `npm run lint`, `tests/**/*.ts`, `README.md`, `1.0`')).toEqual(['apps/public/src/app.ts', 'README.md']);
  });
});

describe('the rule: Done needs automated tests', () => {
  it('rejects Done without a cited test file', () => {
    expect(check(table(row('AG-01', 'Done', '`apps/public/src/app.ts`')), ['apps/public/src/app.ts']).join(' ')).toMatch(/requires at least one cited automated test/);
  });
  it('rejects Done when the only evidence is a document, not a test', () => {
    expect(check(table(row('AG-01', 'Done', '—', '`docs/plan/GAP_LOG.md`')), ['docs/plan/GAP_LOG.md']).join(' ')).toMatch(/requires at least one cited automated test/);
  });
  it('accepts Done with an existing test file', () => {
    expect(check(table(row('AG-01', 'Done', '`a/b.ts`', '`tests/unit/x.test.ts`')), ['a/b.ts', 'tests/unit/x.test.ts'])).toEqual([]);
  });
  it('rejects cited files that do not exist, in any status', () => {
    expect(check(table(row('AG-01', 'Todo', '`nope/missing.ts`'))).join(' ')).toMatch(/does not exist: nope\/missing\.ts/);
  });
  it('rejects unknown statuses, duplicate and malformed ids, and empty fields', () => {
    const msgs = check(table(row('AG-01', 'Finished'), row('AG-02', 'Todo'), row('AG-02', 'Todo'), row('bad id', 'Todo'))).join(' | ');
    expect(msgs).toMatch(/unknown status "Finished"/);
    expect(msgs).toMatch(/duplicate id/);
    expect(msgs).toMatch(/malformed id/);
  });
  it('requires Done-doc and Partial to cite something', () => {
    expect(check(table(row('AG-01', 'Done-doc'), row('AG-02', 'Partial'))).join(' ')).toMatch(/Done-doc requires a cited document[\s\S]*Partial requires cited/);
  });
  it('allows Todo, Gated and Human without citations', () => {
    expect(check(table(row('AG-01', 'Todo'), row('AG-02', 'Gated'), row('AG-03', 'Human')))).toEqual([]);
  });
});

describe('Superseded: replaced by the owner direction, never silently', () => {
  const sup = (id: string, req: string) => `| ${id} | src | ${req} | Superseded | — | — |`;
  it('must name the replacing PD requirement', () => {
    expect(check(table(sup('DS-10', 'Explore page (replaced)'))).join(' ')).toMatch(/must name the replacing requirement/);
    expect(check(table(sup('DS-10', 'Explore page (replaced by PD-06)')))).toEqual([]);
  });
  it('is counted separately and is not outstanding work', () => {
    const rows = parseMatrix(table(sup('DS-10', 'x (PD-06)'), row('A-2', 'Todo')));
    expect(summarize(rows)).toMatchObject({ Superseded: 1, Todo: 1, total: 2 });
  });
});

describe('summary block', () => {
  const rows = parseMatrix(table(row('A-1', 'Done', '—', '`tests/unit/x.test.ts`'), row('A-2', 'Todo'), row('A-3', 'Todo')));
  it('counts per status', () => expect(summarize(rows)).toMatchObject({ Done: 1, Todo: 2, total: 3 }));
  it('renders a table and replaces only the generated block', () => {
    const md = `before\n${SUMMARY_START}\nold\n${SUMMARY_END}\nafter`;
    const out = withSummary(md, rows);
    expect(out.startsWith('before\n')).toBe(true);
    expect(out.endsWith('\nafter')).toBe(true);
    expect(out).toContain(renderSummary(rows));
    expect(out).not.toContain('\nold\n');
    expect(() => withSummary('no markers', rows)).toThrow(/markers/);
  });
});

describe('the real REQUIREMENTS_TRACEABILITY.md', () => {
  const md = readFileSync(resolve(root, 'REQUIREMENTS_TRACEABILITY.md'), 'utf8');
  const rows = parseMatrix(md);
  it('has no rule violations (every Done row cites a real test file; every cited file exists)', () => {
    expect(validateRows(rows, exists)).toEqual([]);
  });
  it('has an up-to-date generated summary (run `npm run docs:traceability` after editing)', () => {
    expect(withSummary(md, rows)).toBe(md);
  });
  it('tracks every acceptance test id from spec/06 as T-<id>', () => {
    const ids = acceptanceIds(readFileSync(resolve(root, 'spec/06-testing-delivery.md'), 'utf8'));
    expect(ids.length).toBe(30); // D01-D08, A01-A10, U01-U04, X01-X04, O01-O04
    const have = new Set(rows.map((r) => r.id));
    expect(ids.filter((id) => !have.has(`T-${id}`))).toEqual([]);
  });
  it('covers every source document of the engineering package', () => {
    // Source column prefixes: AGENTS, 01..06 (the six specs), OWNER (OWNER_SETUP.md)
    for (const prefix of ['AGENTS', '01 ', '02 ', '03 ', '04 ', '05 ', '06 ', 'OWNER']) {
      expect(rows.some((r) => r.source.startsWith(prefix)), prefix).toBe(true);
    }
  });
  it('has no requirement marked Done that is also described as not built', () => {
    for (const r of rows.filter((x) => x.status === 'Done')) expect(r.requirement + r.implementation, r.id).not.toMatch(/not built|not implemented|\bTODO\b/i);
  });
});

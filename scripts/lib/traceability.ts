// Requirements-traceability matrix: parsing, validation and summary (see REQUIREMENTS_TRACEABILITY.md).
// The rule it enforces: a requirement may only be marked implemented ("Done") when it cites at least one real
// automated test file; every file path cited anywhere in the matrix must exist.

export const STATUSES = ['Done', 'Done-doc', 'Partial', 'Todo', 'Gated', 'Human', 'Superseded'] as const;
export type Status = (typeof STATUSES)[number];

export const STATUS_MEANING: Record<Status, string> = {
  Done: 'Implemented and covered by automated tests that have been run and passed',
  'Done-doc': 'A documentation or process requirement, met by the cited document (no code to test)',
  Partial: 'Some of the requirement is implemented and tested; the rest is not',
  Todo: 'Not implemented yet; planned in a later phase and not blocked',
  Gated: 'Needs an owner, partner or provider action before it can be completed',
  Human: 'Can only be verified by people (assistive technology, devices, co-design); never marked done by automation',
  Superseded: 'Replaced by the owner\'s Product Direction v2 (spec/07); the replacing PD- requirement is named; kept for provenance, not outstanding',
};

export interface Row {
  id: string;
  source: string;
  requirement: string;
  status: string;
  implementation: string;
  tests: string;
  line: number;
}

const ID_PATTERN = /^[A-Z]{1,3}-[A-Za-z0-9.]+$/;
const FILE_EXT = '(md|json|jsonc|ts|mjs|js|css|yml|yaml|sql|html|txt)';
const PATH_TOKEN = new RegExp(`^(\\.?[\\w@.-]+/)*[\\w@.-]+\\.${FILE_EXT}$`);

/** Parses every 6-column table row (ID | Source | Requirement | Status | Implementation | Tests). */
export function parseMatrix(md: string): Row[] {
  const rows: Row[] = [];
  md.split('\n').forEach((raw, i) => {
    const line = raw.trim();
    if (!line.startsWith('|') || !line.endsWith('|')) return;
    const cells = line.slice(1, -1).split('|').map((c) => c.trim());
    if (cells.length !== 6) return;
    const [id, source, requirement, status, implementation, tests] = cells as [string, string, string, string, string, string];
    if (id === 'ID' || /^:?-{3,}:?$/.test(id)) return; // header and separator
    rows.push({ id, source, requirement, status, implementation, tests, line: i + 1 });
  });
  return rows;
}

/** File paths cited in backticks in a cell. Tokens with spaces or wildcards, and URL-style paths, are not files. */
export function pathTokens(cell: string): string[] {
  const out: string[] = [];
  for (const m of cell.matchAll(/`([^`]+)`/g)) {
    const t = m[1] as string;
    if (!t.includes(' ') && !t.includes('*') && PATH_TOKEN.test(t)) out.push(t);
  }
  return out;
}

export function validateRows(rows: readonly Row[], fileExists: (path: string) => boolean): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  const bad = (r: Row, msg: string) => problems.push(`line ${r.line} ${r.id}: ${msg}`);
  for (const r of rows) {
    if (!ID_PATTERN.test(r.id)) bad(r, `malformed id "${r.id}"`);
    if (seen.has(r.id)) bad(r, 'duplicate id');
    seen.add(r.id);
    if (r.source === '' || r.requirement === '') bad(r, 'source and requirement are required');
    if (!(STATUSES as readonly string[]).includes(r.status)) {
      bad(r, `unknown status "${r.status}"`);
      continue;
    }
    const impl = pathTokens(r.implementation);
    const tests = pathTokens(r.tests);
    for (const p of [...impl, ...tests]) if (!fileExists(p)) bad(r, `cited file does not exist: ${p}`);
    const testFiles = tests.filter((t) => t.startsWith('tests/'));
    if (r.status === 'Done' && testFiles.length === 0) bad(r, 'status Done requires at least one cited automated test file under tests/');
    if (r.status === 'Done-doc' && impl.length + tests.length === 0) bad(r, 'status Done-doc requires a cited document');
    if (r.status === 'Partial' && impl.length + tests.length === 0) bad(r, 'status Partial requires cited implementation or tests');
    if (r.status === 'Human' && /\bDone\b/.test(r.implementation)) bad(r, 'Human-only requirements cannot be marked done by automation');
    if (r.status === 'Superseded' && !/\bPD-\d{2}\b/.test(r.requirement)) bad(r, 'status Superseded must name the replacing requirement (PD-nn) in the requirement text');
  }
  return problems;
}

export type Counts = Record<Status, number> & { total: number };

export function summarize(rows: readonly Row[]): Counts {
  const c = { Done: 0, 'Done-doc': 0, Partial: 0, Todo: 0, Gated: 0, Human: 0, Superseded: 0, total: 0 } as Counts;
  for (const r of rows) {
    if ((STATUSES as readonly string[]).includes(r.status)) c[r.status as Status] += 1;
    c.total += 1;
  }
  return c;
}

export const SUMMARY_START = '<!-- summary:start -->';
export const SUMMARY_END = '<!-- summary:end -->';

export function renderSummary(rows: readonly Row[]): string {
  const c = summarize(rows);
  const pct = (n: number) => (c.total === 0 ? '0' : ((n / c.total) * 100).toFixed(0));
  const lines = ['| Status | Count | Share | Meaning |', '|---|---:|---:|---|'];
  for (const s of STATUSES) lines.push(`| ${s} | ${c[s]} | ${pct(c[s])}% | ${STATUS_MEANING[s]} |`);
  lines.push(`| **Total** | **${c.total}** | | |`);
  return lines.join('\n');
}

/** Replaces the generated block between the summary markers. Throws if the markers are missing. */
export function withSummary(md: string, rows: readonly Row[]): string {
  const a = md.indexOf(SUMMARY_START);
  const b = md.indexOf(SUMMARY_END);
  if (a < 0 || b < a) throw new Error('summary markers not found');
  return `${md.slice(0, a + SUMMARY_START.length)}\n${renderSummary(rows)}\n${md.slice(b)}`;
}

/** Acceptance-test ids (D01..O04) listed in the table of spec/06-testing-delivery.md. */
export function acceptanceIds(spec06: string): string[] {
  return [...spec06.matchAll(/^\|\s*([A-Z]\d{2})\s*\|/gm)].map((m) => m[1] as string);
}

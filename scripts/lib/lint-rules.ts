// Project-specific lint rules (ADR-0003). Pure functions so each rule is unit-tested.
export interface Violation {
  file: string;
  line: number;
  rule: string;
  message: string;
}

const SOURCE = /\.(ts|mjs|js)$/;
const TEXT_FILE = /\.(ts|mjs|js|json|jsonc|sql|ya?ml|css|html|md)$/;
const isWorkerOrShared = (p: string) => (p.startsWith('apps/') || p.startsWith('packages/shared/src/')) && SOURCE.test(p);
const CLOCK_FREE = new Set(['packages/shared/src/aggregation.ts', 'packages/shared/src/filtering.ts', 'packages/shared/src/validation.ts']);
/** Files allowed to use console (a future central logger that writes only route, status, timing and request id). */
const CONSOLE_ALLOWED = new Set(['packages/shared/src/log.ts']);

/** Code points that must never appear in source: bidi controls, zero-width characters, separators, BOM. */
export function isInvisibleCodePoint(cp: number): boolean {
  return (
    (cp >= 0x200b && cp <= 0x200f) ||
    cp === 0x2028 ||
    cp === 0x2029 ||
    (cp >= 0x202a && cp <= 0x202e) ||
    (cp >= 0x2060 && cp <= 0x2064) ||
    (cp >= 0x2066 && cp <= 0x2069) ||
    cp === 0xfeff ||
    cp === 0x061c
  );
}

/**
 * Well-known credential formats. Deliberately narrow (low false positives); this is a tripwire, not a
 * full scanner. Public Turnstile TEST keys (1x000...AA, 2x000...AA, 3x000...FF) are not matched.
 */
const SECRET_PATTERNS: readonly { name: string; re: RegExp }[] = [
  { name: 'private key block', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { name: 'GitHub token', re: /\bgh[pousr]_[A-Za-z0-9]{36,}\b/ },
  { name: 'GitHub fine-grained token', re: /\bgithub_pat_[A-Za-z0-9_]{50,}\b/ },
  { name: 'AWS access key id', re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'Slack token', re: /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/ },
  { name: 'Turnstile live secret key', re: /\b0x4[A-Za-z0-9_-]{30,}\b/ },
  { name: 'JSON Web Token', re: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/ },
  { name: 'credential in URL', re: /\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@]+:[^\s/@]{3,}@[^\s/]+/i },
];

function lineRules(file: string, text: string, out: Violation[]): void {
  const lines = text.split('\n');
  const codeFile = SOURCE.test(file);
  lines.forEach((raw, i) => {
    const line = i + 1;
    const add = (rule: string, message: string) => out.push({ file, line, rule, message });

    if (TEXT_FILE.test(file) && !file.startsWith('scripts/lib/lint-rules')) {
      for (const p of SECRET_PATTERNS) {
        if (p.re.test(raw)) {
          add('no-secrets', `looks like a ${p.name}; secrets belong in the Worker/GitHub secret store, never in the repository`);
          break;
        }
      }
    }
    if (TEXT_FILE.test(file)) {
      for (const ch of raw) {
        if (isInvisibleCodePoint(ch.codePointAt(0) as number)) {
          add('no-invisible-characters', 'invisible or bidirectional control character in source (Trojan Source risk)');
          break;
        }
      }
    }
    // Code rules protect shipped product code only (Workers, shared logic, browser bundles).
    if (!codeFile || !(file.startsWith('apps/') || file.startsWith('packages/'))) return;
    const code = raw.replace(/\/\/.*$/, ''); // ignore trailing line comments for the checks below

    if (/\b(innerHTML|outerHTML|insertAdjacentHTML)\b|document\.write\s*\(/.test(code)) {
      add('no-unsafe-html-sink', 'use textContent/DOM APIs or the escaping html`` helper; never inject HTML from data');
    }
    if (/\beval\s*\(|new\s+Function\s*\(/.test(code)) add('no-eval', 'eval / new Function is not allowed');
    if (/SELECT\s+\*/i.test(code) && (file.startsWith('apps/') || file.startsWith('packages/'))) {
      add('no-select-star', 'name columns explicitly; SELECT * can leak private fields (spec 03)');
    }
    if (isWorkerOrShared(file) && !CONSOLE_ALLOWED.has(file) && /\bconsole\s*\./.test(code)) {
      add('no-raw-console', 'do not log directly; production logs carry only route, result code, timing and request id');
    }
    if (CLOCK_FREE.has(file) && /Date\.now\s*\(|new\s+Date\s*\(\s*\)/.test(code)) {
      add('injectable-clock', 'logic modules must take "today" as an argument, never read the system clock');
    }
  });
}

const EXACT_VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

function packageJsonRules(file: string, text: string, out: Violation[]): void {
  let pkg: Record<string, unknown>;
  try {
    pkg = JSON.parse(text) as Record<string, unknown>;
  } catch {
    out.push({ file, line: 1, rule: 'valid-json', message: 'package.json is not valid JSON' });
    return;
  }
  for (const section of ['dependencies', 'devDependencies', 'optionalDependencies']) {
    const deps = pkg[section];
    if (typeof deps !== 'object' || deps === null) continue;
    for (const [name, version] of Object.entries(deps as Record<string, unknown>)) {
      if (typeof version !== 'string' || !EXACT_VERSION.test(version)) {
        out.push({ file, line: 1, rule: 'exact-version-pins', message: `${section}.${name} must be an exact version, got ${JSON.stringify(version)}` });
      }
    }
  }
}

function workflowRules(file: string, text: string, out: Violation[]): void {
  text.split('\n').forEach((raw, i) => {
    const m = /^\s*-?\s*uses:\s*(\S+)/.exec(raw);
    if (!m) return;
    const ref = m[1] as string;
    if (ref.startsWith('./')) return;
    if (!/^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/.test(ref)) {
      out.push({ file, line: i + 1, rule: 'actions-pinned-by-sha', message: `action must be pinned to a full commit SHA: ${ref}` });
    }
  });
}

function wranglerRules(file: string, text: string, out: Violation[]): void {
  text.split('\n').forEach((raw, i) => {
    if (/"remote"\s*:\s*true/.test(raw.replace(/\/\/.*$/, ''))) {
      out.push({ file, line: i + 1, rule: 'no-remote-bindings', message: 'remote bindings are forbidden in committed config (spec 02)' });
    }
  });
}

/** Lints one file's content. `file` is a repo-relative POSIX path. */
export function lintText(file: string, text: string): Violation[] {
  const out: Violation[] = [];
  lineRules(file, text, out);
  if (/(^|\/)package\.json$/.test(file) && !file.includes('node_modules/')) packageJsonRules(file, text, out);
  if (/^\.github\/workflows\/.+\.ya?ml$/.test(file)) workflowRules(file, text, out);
  if (/wrangler\.jsonc?$/.test(file)) wranglerRules(file, text, out);
  return out;
}

/** Tracked-file rules: secrets files must never be committed (only the .example placeholder). */
export function lintTrackedFiles(files: readonly string[]): Violation[] {
  const out: Violation[] = [];
  for (const f of files) {
    const base = f.split('/').pop() ?? f;
    if (/^\.dev\.vars/.test(base) && base !== '.dev.vars.example') {
      out.push({ file: f, line: 1, rule: 'no-tracked-secrets-files', message: '.dev.vars* must not be committed (only .dev.vars.example)' });
    }
    if (/^\.env(\.|$)/.test(base) && base !== '.env.example') {
      out.push({ file: f, line: 1, rule: 'no-tracked-secrets-files', message: '.env files must not be committed' });
    }
    if (/\.(sqlite3?|db)$/.test(base) || /\.pem$|\.key$/.test(base)) {
      out.push({ file: f, line: 1, rule: 'no-tracked-secrets-files', message: 'database snapshots and key files must not be committed' });
    }
  }
  return out;
}

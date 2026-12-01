// Proves each project lint rule (ADR-0003) fires on bad input and stays quiet on good input.
import { describe, expect, it } from 'vitest';
import { isInvisibleCodePoint, lintText, lintTrackedFiles } from '../../scripts/lib/lint-rules.ts';

const rules = (file: string, text: string) => lintText(file, text).map((v) => v.rule);
const W = 'apps/public/src/worker.ts';

describe('code rules (product code only)', () => {
  it.each([
    ['el.innerHTML = x;', 'no-unsafe-html-sink'],
    ['el.outerHTML = x;', 'no-unsafe-html-sink'],
    ['el.insertAdjacentHTML("beforeend", x);', 'no-unsafe-html-sink'],
    ['document.write(x);', 'no-unsafe-html-sink'],
    ['eval("1+1");', 'no-eval'],
    ['const f = new Function("return 1");', 'no-eval'],
    ['db.prepare("SELECT * FROM locations");', 'no-select-star'],
    ['console.log(request.url);', 'no-raw-console'],
  ])('flags %s', (code, rule) => {
    expect(rules(W, code)).toContain(rule);
  });
  it('ignores matches that appear only in a trailing comment', () => {
    expect(rules(W, 'const a = 1; // never use innerHTML here')).toEqual([]);
  });
  it('does not apply code rules to tests, scripts or docs', () => {
    expect(rules('tests/unit/x.test.ts', 'el.innerHTML = x; eval("1");')).toEqual([]);
    expect(rules('scripts/tool.mjs', 'console.log("hi")')).toEqual([]);
  });
  it('allows the central logger to use console and nothing else', () => {
    expect(rules('packages/shared/src/log.ts', 'console.info(line);')).toEqual([]);
    expect(rules('packages/shared/src/http.ts', 'console.info(line);')).toContain('no-raw-console');
  });
  it('forbids reading the clock inside logic modules', () => {
    expect(rules('packages/shared/src/aggregation.ts', 'const t = Date.now();')).toContain('injectable-clock');
    expect(rules('packages/shared/src/filtering.ts', 'const t = new Date();')).toContain('injectable-clock');
    expect(rules('packages/shared/src/dates.ts', 'const t = new Date(Date.UTC(2020, 0, 1));')).toEqual([]);
  });
});

describe('invisible characters (Trojan Source)', () => {
  it.each([0x200b, 0x200e, 0x202e, 0x2066, 0x2028, 0xfeff, 0x061c, 0x2060])('flags code point %s', (cp) => {
    expect(isInvisibleCodePoint(cp)).toBe(true);
    expect(rules('docs/x.md', `a${String.fromCodePoint(cp)}b`)).toContain('no-invisible-characters');
  });
  it('allows normal and accented text, emoji and joiners used in real text are not source-flagged except ZWJ range', () => {
    expect(isInvisibleCodePoint(0x65)).toBe(false);
    expect(isInvisibleCodePoint(0xe9)).toBe(false);
    expect(rules('docs/x.md', 'Café Lumière — plain text')).toEqual([]);
  });
});

describe('dependency pins', () => {
  const pkg = (deps: Record<string, string>) => JSON.stringify({ name: 'x', devDependencies: deps });
  it('accepts exact versions and prereleases', () => {
    expect(rules('package.json', pkg({ a: '1.2.3', b: '5.20261127.1-beta' }))).toEqual([]);
  });
  it.each(['^1.2.3', '~1.2.3', '*', 'latest', '>=1', '1.x', ''])('rejects %j', (v) => {
    expect(rules('packages/shared/package.json', pkg({ a: v }))).toContain('exact-version-pins');
  });
  it('reports invalid JSON', () => {
    expect(rules('package.json', '{nope')).toContain('valid-json');
  });
  it('ignores a package.json inside node_modules', () => {
    expect(rules('node_modules/x/package.json', pkg({ a: '^1.0.0' }))).toEqual([]);
  });
});

describe('workflow action pins', () => {
  const sha = 'a'.repeat(40);
  it('accepts full SHAs and local actions', () => {
    expect(rules('.github/workflows/ci.yml', `steps:\n  - uses: actions/checkout@${sha} # v1\n  - uses: ./local-action`)).toEqual([]);
  });
  it.each(['actions/checkout@v4', 'actions/checkout@main', `actions/checkout@${'a'.repeat(39)}`, 'actions/checkout'])('rejects %s', (ref) => {
    expect(rules('.github/workflows/ci.yml', `    - uses: ${ref}`)).toContain('actions-pinned-by-sha');
  });
});

describe('wrangler and tracked-file rules', () => {
  it('forbids remote bindings', () => {
    expect(rules('apps/public/wrangler.jsonc', '{ "d1_databases": [{ "remote": true }] }')).toContain('no-remote-bindings');
    expect(rules('apps/public/wrangler.jsonc', '{ "remote": false } // "remote": true in a comment')).toEqual([]);
  });
  it('rejects tracked secrets, env files, databases and keys but allows the example placeholder', () => {
    const v = lintTrackedFiles(['.dev.vars', '.dev.vars.production', '.env', '.env.local', 'data/x.sqlite', 'k/server.pem', 'cert.key']);
    expect(v).toHaveLength(7);
    expect(lintTrackedFiles(['.dev.vars.example', '.env.example', 'src/a.ts'])).toEqual([]);
  });
});

describe('secret tripwire', () => {
  // Built at runtime so this file itself never contains a token-shaped literal.
  const fakes: Record<string, string> = {
    'GitHub token': `token = "${'gh' + 'p_'}${'A1b2'.repeat(9)}"`,
    'private key': `${'-----BEGIN '}${'RSA PRIVATE KEY'}${'-----'}`,
    'AWS key id': `id=${'AK' + 'IA'}${'ABCDEFGHIJKLMNOP'}`,
    'Turnstile live secret': `TURNSTILE_SECRET=${'0x' + '4'}${'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'}`,
    'JWT': `const t = "${'ey' + 'J'}${'hbGciOiJSUzI1NiJ9'}.${'ey' + 'J'}${'zdWIiOiIxMjM0NTY3ODkw'}.${'abcdefghijklmnop'}"`,
    'credential in URL': `DATABASE=${'postgres:' + '//'}${'admin'}:${'hunter2pass'}${'@'}db.internal/app`,
  };
  it.each(Object.keys(fakes))('flags a %s', (name) => {
    expect(rules('docs/notes.md', fakes[name] as string)).toContain('no-secrets');
  });
  it('allows the documented public Turnstile test keys, placeholders and ordinary URLs', () => {
    expect(rules('tests/x.ts', "const key = '1x00000000000000000000AA';")).toEqual([]);
    expect(rules('.dev.vars.example', 'TURNSTILE_SECRET=local-only-placeholder')).toEqual([]);
    expect(rules('docs/a.md', 'See https://developers.cloudflare.com/turnstile/ and http://localhost:8787/x')).toEqual([]);
  });
});


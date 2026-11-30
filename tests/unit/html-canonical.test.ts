// Covers: A03 (XSS payloads escaped at the sink, unsafe URL schemes rejected),
//         A05 (idempotency hash is stable and scoped by endpoint and location).
import { describe, expect, it } from 'vitest';
import { escapeHtml, html, raw, safeUrl } from '../../packages/shared/src/html.ts';
import { canonicalJson, payloadHash, sha256Hex } from '../../packages/shared/src/canonical.ts';
import { foldForSearch, normalizeText, codePointLength } from '../../packages/shared/src/text.ts';

describe('html escaping (A03)', () => {
  it('escapes markup characters, quotes and backticks', () => {
    expect(escapeHtml('<script>alert(1)</script>')).toBe('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(escapeHtml(`"'\`&`)).toBe('&quot;&#39;&#96;&amp;');
  });
  it('escapes interpolations in element and attribute contexts', () => {
    const evil = '"><img src=x onerror=alert(1)>';
    const out = html`<a title="${evil}">${evil}</a>`.toString();
    expect(out).not.toContain('<img');
    expect(out).toBe('<a title="&quot;&gt;&lt;img src=x onerror=alert(1)&gt;">&quot;&gt;&lt;img src=x onerror=alert(1)&gt;</a>');
  });
  it('does not double-escape SafeHtml and supports nested templates and arrays', () => {
    const li = (s: string) => html`<li>${s}</li>`;
    expect(html`<ul>${['a<b', 'c'].map(li)}</ul>`.toString()).toBe('<ul><li>a&lt;b</li><li>c</li></ul>');
    expect(html`${raw('<b>ok</b>')}`.toString()).toBe('<b>ok</b>');
  });
  it('renders null, undefined and booleans as nothing and numbers as text', () => {
    expect(html`[${null}][${undefined}][${false}][${true}][${42}]`.toString()).toBe('[][][][][42]');
  });
  it('refuses to render arbitrary objects (catches accidental "[object Object]")', () => {
    expect(() => html`${{ a: 1 }}`).toThrow(TypeError);
  });
  it('keeps stored SQL-injection text inert as text', () => {
    expect(html`${"'; DROP TABLE locations; --"}`.toString()).toBe('&#39;; DROP TABLE locations; --');
  });
});

describe('safeUrl allowlist', () => {
  it.each(['/locations/abc', '/', 'https://example.org/a?b=c', 'http://example.org', 'mailto:help@example.org'])('allows %s', (u) => {
    expect(safeUrl(u)).toBe(u);
  });
  it.each([
    'javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,<script>1</script>', 'vbscript:x', '//evil.example', '/\\evil.example',
    ' https://example.org', 'https://exa mple.org', 'https://example.org\n', 'file:///etc/passwd', '', 'relative/path', 'mailto:', 'https://',
  ])('rejects %j', (u) => {
    expect(safeUrl(u)).toBe('');
  });
});

describe('canonical JSON and payload hash (A05)', () => {
  it('sorts keys recursively', () => {
    expect(canonicalJson({ b: 1, a: { d: [3, { z: 1, y: 2 }], c: null } })).toBe('{"a":{"c":null,"d":[3,{"y":2,"z":1}]},"b":1}');
  });
  it('rejects values JSON cannot represent', () => {
    expect(() => canonicalJson({ a: undefined })).toThrow(TypeError);
    expect(() => canonicalJson({ a: NaN })).toThrow(TypeError);
    expect(() => canonicalJson({ a: Infinity })).toThrow(TypeError);
    expect(() => canonicalJson({ a: () => 1 })).toThrow(TypeError);
  });
  it('matches a known SHA-256 vector', async () => {
    expect(await sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
  it('ignores request id, token and key order; differs by endpoint, location and content', async () => {
    const a = await payloadHash('contribution', 'loc-1', { mode: 'quick', ratings: { x: 1, y: 2 }, request_id: 'r1', turnstile_token: 't1' });
    const b = await payloadHash('contribution', 'loc-1', { turnstile_token: 't2', ratings: { y: 2, x: 1 }, request_id: 'r2', mode: 'quick' });
    expect(a).toBe(b);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(await payloadHash('contribution', 'loc-2', { mode: 'quick', ratings: { x: 1, y: 2 } })).not.toBe(a);
    expect(await payloadHash('suggestion', 'loc-1', { mode: 'quick', ratings: { x: 1, y: 2 } })).not.toBe(a);
    expect(await payloadHash('contribution', 'loc-1', { mode: 'quick', ratings: { x: 1, y: 3 } })).not.toBe(a);
  });
});

describe('text helpers', () => {
  it('folds case and diacritics for search', () => {
    expect(foldForSearch('  Café   LUMIÈRE ')).toBe('cafe lumiere');
    expect(foldForSearch(String.fromCodePoint(0x65, 0x301))).toBe('e');
  });
  it('counts code points', () => {
    expect(codePointLength('abc')).toBe(3);
    expect(codePointLength(String.fromCodePoint(0x1f600, 0x1f600))).toBe(2);
  });
  it('keeps joiners used by real scripts', () => {
    const zwj = String.fromCodePoint(0x1f469, 0x200d, 0x1f4bb);
    expect(normalizeText(zwj, { multiline: false })).toEqual({ ok: true, value: zwj });
  });
  it('collapses runs of blank lines in multi-line text', () => {
    expect(normalizeText('a\n\n\n\nb', { multiline: true })).toEqual({ ok: true, value: 'a\n\nb' });
  });
});

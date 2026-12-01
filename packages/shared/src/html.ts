// Auto-escaping HTML template helper. Every interpolated value is escaped unless it is already
// SafeHtml (produced by this module). No innerHTML, no inline script/JSON embedding anywhere.

const ESCAPES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
  '`': '&#96;',
};

/** Escapes text for element content AND double- or single-quoted attribute values. */
export function escapeHtml(s: string): string {
  return s.replace(/[&<>"'`]/g, (c) => ESCAPES[c] as string);
}

export class SafeHtml {
  readonly value: string;
  constructor(value: string) {
    this.value = value;
  }
  toString(): string {
    return this.value;
  }
}

/** Marks a string as trusted markup. Only for compile-time constants and output of `html`. */
export function raw(trusted: string): SafeHtml {
  return new SafeHtml(trusted);
}

function render(value: unknown): string {
  if (value === null || value === undefined || value === false || value === true) return '';
  if (value instanceof SafeHtml) return value.value;
  if (typeof value === 'string') return escapeHtml(value);
  if (typeof value === 'number' || typeof value === 'bigint') return escapeHtml(String(value));
  if (Array.isArray(value)) return value.map(render).join('');
  throw new TypeError('html: unsupported interpolation value');
}

/**
 * Tagged template. Always write attribute values in quotes: attr="${value}".
 * Arrays are concatenated; null/undefined/booleans render as nothing.
 */
export function html(strings: TemplateStringsArray, ...values: unknown[]): SafeHtml {
  let out = '';
  for (let i = 0; i < strings.length; i++) {
    out += strings[i] as string;
    if (i < values.length) out += render(values[i]);
  }
  return new SafeHtml(out);
}

/**
 * URL allowlist for href/src built from data: same-site absolute paths, http(s) and mailto only.
 * Returns '' (an inert value) for anything else, including javascript:, data:, protocol-relative
 * URLs, and anything containing whitespace or control characters.
 */
export function safeUrl(u: string): string {
  if (u.length === 0 || u.length > 2048) return '';
  for (const ch of u) {
    const cp = ch.codePointAt(0) as number;
    if (cp <= 0x20 || (cp >= 0x7f && cp <= 0x9f)) return '';
  }
  if (u.startsWith('/') && !u.startsWith('//') && !u.startsWith('/\\')) return u;
  if (/^https?:\/\/[^/\\]+/i.test(u)) return u;
  if (/^mailto:[^\s@]+@[^\s@]+$/i.test(u)) return u;
  return '';
}

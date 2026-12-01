// Plain-text normalisation shared by validation and rendering helpers.
// Rules (spec 03): NFC, trim, length in code points, no control characters except line breaks.

/**
 * Code points rejected in user text: C0/C1 controls (including tab), DEL, line/paragraph
 * separators, and bidi embedding/override/isolate controls that can visually reorder text.
 * Joiners (ZWJ/ZWNJ) and directional marks used by real scripts are NOT rejected.
 * Written as numeric ranges so the source contains no invisible characters.
 */
export function isForbiddenCodePoint(cp: number): boolean {
  return (
    cp <= 0x1f || // C0 controls (line feed is handled by the caller for multi-line fields)
    (cp >= 0x7f && cp <= 0x9f) || // DEL and C1 controls
    cp === 0x2028 || // line separator
    cp === 0x2029 || // paragraph separator
    (cp >= 0x202a && cp <= 0x202e) || // bidi embedding/override
    (cp >= 0x2066 && cp <= 0x2069) // bidi isolates
  );
}

export function codePointLength(s: string): number {
  let n = 0;
  for (const _ of s) n++;
  return n;
}

export interface NormalizeOptions {
  multiline: boolean;
}

export type NormalizeResult = { ok: true; value: string } | { ok: false; problem: 'control' };

/** NFC + CRLF/CR to LF + trim. Single-line fields reject any line break. */
export function normalizeText(input: string, opts: NormalizeOptions): NormalizeResult {
  const s = input.normalize('NFC').replace(/\r\n?/g, '\n').trim();
  for (const ch of s) {
    const cp = ch.codePointAt(0) as number;
    if (cp === 0x0a) {
      if (!opts.multiline) return { ok: false, problem: 'control' };
      continue;
    }
    if (isForbiddenCodePoint(cp)) return { ok: false, problem: 'control' };
  }
  // Collapse 3+ line breaks so stored text is compact and deterministic.
  return { ok: true, value: opts.multiline ? s.replace(/\n{3,}/g, '\n\n') : s };
}

/** Search/matching key: lower-case, diacritics removed, whitespace collapsed (spec 03 search). */
export function foldForSearch(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

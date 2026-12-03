// No partner is confirmed yet, so nothing may name one or imply a partnership; once one is confirmed it appears as before.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parsePublicConfig, publicConfigView } from '../../packages/shared/src/config.ts';
import { html } from '../../packages/shared/src/html.ts';
import { parseJsonc } from '../../scripts/lib/config-rules.ts';
import type { Json } from '../../scripts/lib/config-rules.ts';
import { layout } from '../../apps/public/src/templates/layout.ts';
import { aboutPage, privacyPage } from '../../apps/public/src/templates/pages.ts';

const local = (parseJsonc(readFileSync(resolve(import.meta.dirname, '../../apps/public/wrangler.jsonc'), 'utf8')) as Record<string, Json>)['vars'] as Record<string, string>;
const config = (partner: string | undefined) => {
  const r = parsePublicConfig({ ...local, PARTNER_NAME: partner });
  if (!r.ok) throw new Error(r.problems.join(', '));
  return r.config;
};
const page = (partner: string | undefined): string => {
  const c = config(partner);
  return layout({ title: 'T', config: c, path: '/', main: html`${aboutPage(c)}${privacyPage(c)}` });
};

describe('without a confirmed partner', () => {
  for (const [label, value] of [['an empty value', ''], ['the owner-supplied placeholder', 'OWNER_SUPPLIED'], ['nothing at all', undefined]] as const) {
    it(`reads ${label} as "no partner" and the pages say so plainly`, () => {
      expect(config(value).partnerName).toBeNull();
      const text = page(value);
      expect(text).toContain('Tyne &amp; Sense is a pilot project.');
      expect(text).toContain('It is a pilot project.');
      expect(text).toContain('will be confirmed before public contributions open.');
      expect(text).not.toMatch(/run with|pilot run with|confirmed by/i);
    });
  }
  it('shows no partner in the public settings either', () => {
    expect(publicConfigView(config(''), '1.0').partner_name).toBeNull();
  });
});

describe('with a confirmed partner', () => {
  it('names it where it always did', () => {
    const text = page('Example Partner');
    expect(text).toContain('Tyne &amp; Sense is run with Example Partner.');
    expect(text).toContain('It is a pilot run with Example Partner.');
    expect(text).toContain('confirmed before public contributions open by Example Partner.');
  });
});

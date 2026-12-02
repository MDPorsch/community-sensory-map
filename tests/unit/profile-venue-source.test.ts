// A place's own page is shown quietly beside "Information from the venue, checked <date>", only for a plain https link, and a place
// nobody has assessed is one calm line rather than eight "No ... information yet" tiles.
import { describe, expect, it } from 'vitest';
import { profilePage } from '../../apps/public/src/templates/profile.ts';
import { buildProfile, venueSource } from '../../packages/shared/src/read-model.ts';
import { buildFixtures } from '../fixtures/index.ts';
import { profileDataFor } from '../fixtures/domain.ts';
import { TEST_TODAY } from '../fixtures/index.ts';

const fx = buildFixtures();
const render = (extras: { venue_url: string | null; venue_checked_on: string | null }, key = 'leisure'): string => {
  const data = profileDataFor(fx, key);
  const p = buildProfile({ ...data, extras: { ...data.extras, ...extras } }, TEST_TODAY)!;
  return String(profilePage(p, { supportEmail: null, sharing: false }));
};

describe('venueSource (what the page is ever given)', () => {
  it('passes a plain https link, with the day it was read when that is a real date', () => {
    expect(venueSource('https://example.org/visit', '2026-12-01')).toEqual({ url: 'https://example.org/visit', checked_on: '2026-12-01' });
    expect(venueSource('https://example.org/visit', null)).toEqual({ url: 'https://example.org/visit', checked_on: null });
    expect(venueSource('https://example.org/visit', 'yesterday')).toEqual({ url: 'https://example.org/visit', checked_on: null });
  });
  it('passes nothing that is not a plain https link', () => {
    for (const bad of [null, '', 'http://example.org', 'javascript:alert(1)', 'https://exa mple.org', 'https://example.org/"onmouseover="x', 'https://example.org/<b>', '//example.org']) expect(venueSource(bad, '2026-12-01'), String(bad)).toBeNull();
  });
});

describe('the profile page', () => {
  it('shows the venue line, the link and the facilities wording only when the venue page was read', () => {
    const html = render({ venue_url: 'https://example.org/visit?a=1&b=2', venue_checked_on: '2026-12-01' });
    expect(html).toContain('Information from the venue, checked 1 December 2026');
    expect(html).toContain('href="https://example.org/visit?a=1&amp;b=2" rel="noopener noreferrer"');
    expect(html).toContain("The venue's own page");
    expect(html).toContain('Sound, light and crowd levels have not been assessed yet.');
    expect(html).toContain("Listed from the venue's own published information, read on 1 December 2026.");
    expect(html).not.toContain('Facilities are checked by the project team');
    expect(html).toContain("come from the venue&#39;s own published information, not from our visits");
  });
  it('links a page that could not be read without claiming anything was read', () => {
    const html = render({ venue_url: 'https://example.org/visit', venue_checked_on: null });
    expect(html).toContain('<a href="https://example.org/visit" rel="noopener noreferrer">');
    expect(html).not.toContain('Information from the venue');
    expect(html).not.toContain('Listed from the venue');
    expect(html).toContain('Nothing has been recorded for this place yet.');
  });
  it('is unchanged for a place with no venue page (every test and made-up place)', () => {
    const html = render({ venue_url: null, venue_checked_on: null });
    expect(html).not.toContain('venue-source');
    expect(html).toContain('Facilities are checked by the project team');
    expect(html).toContain('Nothing has been recorded for this place yet.');
  });
  it('draws no "No ... information yet" tiles for a place with nothing recorded, one calm line instead', () => {
    for (const extras of [{ venue_url: null, venue_checked_on: null }, { venue_url: 'https://example.org/', venue_checked_on: '2026-12-01' }]) {
      const html = render(extras);
      expect(html).not.toContain('class="tile');
      expect(html).not.toContain('No sound information yet');
      expect(html).toContain('Not yet assessed');
      expect((html.match(/No ratings are shown because nothing has been recorded/g) ?? []).length).toBe(1); // said once, inside the collapsed detail
    }
  });
  it('still draws the tiles for a place with recorded evidence', () => {
    const html = render({ venue_url: null, venue_checked_on: null }, 'library');
    expect(html).toContain('class="tile');
  });
});

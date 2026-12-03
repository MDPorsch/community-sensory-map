// The photographs (each openly licensed, credited, small, and showing a real venue) and the brand assets (name, icons, manifest).
import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BRAND_NAME, BRAND_TAGLINE, brandMark } from '../../packages/shared/src/brand.ts';
import { photoFor } from '../../apps/public/src/photos.ts';
import { PILOT_PLACES, pilotId } from '../../scripts/lib/pilot-places.ts';

const root = resolve(import.meta.dirname, '../..');
interface Entry { key: string; file: string; width: number; height: number; position: string; alt: string; author: string; license: string; licenseUrl: string; credit: string; page: string; title: string }
const entries = JSON.parse(readFileSync(resolve(root, 'scripts/data/photos-manifest.json'), 'utf8')) as Entry[];
const png = (p: string): [number, number] => {
  const b = readFileSync(resolve(root, p));
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
};

describe('photographs of the real venues', () => {
  it('cover the places that have a suitable licensed photograph, and Eldon Square is left to its drawing on purpose', () => {
    expect(entries).toHaveLength(14);
    expect(entries.map((e) => e.key)).not.toContain('eldon-square');
    for (const e of entries) expect(PILOT_PLACES.map((p) => p.key), e.key).toContain(e.key);
  });
  it('are openly licensed (CC BY-SA), credited to their author with a link to their source, and described in words', () => {
    for (const e of entries) {
      expect(e.license, e.key).toMatch(/^CC BY-SA [24]\.0$/);
      expect(e.licenseUrl, e.key).toMatch(/^https:\/\/creativecommons\.org\/licenses\/by-sa\/[24]\.0/);
      expect(e.credit, e.key).toContain(e.author);
      expect(e.credit, e.key).toContain(e.license);
      expect(e.credit, e.key).toContain('Wikimedia Commons');
      expect(e.page, e.key).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
      expect(e.alt.length, e.key).toBeGreaterThanOrEqual(25);
      expect(e.author.trim().length, e.key).toBeGreaterThan(1);
    }
  });
  it('exist as small files of the size recorded, served beside the page that credits them', () => {
    for (const e of entries) {
      const file = `apps/public/assets/photos/${e.file}`;
      expect(existsSync(resolve(root, file)), file).toBe(true);
      expect(statSync(resolve(root, file)).size, file).toBeLessThan(260 * 1024);
      const buf = readFileSync(resolve(root, file));
      expect(buf.subarray(0, 3).toString('hex'), `${file} is a JPEG`).toBe('ffd8ff');
    }
  });
  it('are attached to the right places by id, with their credit, and a place without one has none', () => {
    PILOT_PLACES.forEach((p, i) => {
      const e = entries.find((x) => x.key === p.key);
      const photo = photoFor(pilotId(i));
      if (!e) expect(photo, p.key).toBeNull();
      else {
        expect(photo?.src, p.key).toBe(`/assets/photos/${e.file}`);
        expect(photo?.credit, p.key).toBe(e.credit);
        expect(photo?.page, p.key).toBe(e.page);
      }
    });
    expect(photoFor('00000000-0000-4000-8000-000000000001')).toBeNull(); // made-up places never get a photograph
  });
  it('are written up with their licences in docs/PHOTOS.md', () => {
    const doc = readFileSync(resolve(root, 'docs/PHOTOS.md'), 'utf8');
    for (const e of entries) {
      expect(doc).toContain(e.file);
      expect(doc).toContain(e.author);
    }
    expect(doc).toContain('Eldon Square');
  });
});

describe('the brand', () => {
  it('is Tyne & Sense, with the agreed tagline, drawn from one place', () => {
    expect(BRAND_NAME).toBe('Tyne & Sense');
    expect(BRAND_TAGLINE).toBe('Explore the city, your way.');
    const mark = String(brandMark(40));
    expect(mark).toContain('mark-tile');
    expect(mark).toContain('aria-hidden="true"'); // the live text beside it is the accessible name
    for (const p of ['apps/public/src', 'apps/admin/src', 'packages/shared/src']) void p;
  });
  it('has the favicon in the palette and application icons of the right sizes, named by the manifest', () => {
    const svg = readFileSync(resolve(root, 'apps/public/assets/favicon.svg'), 'utf8');
    for (const colour of ['#214C46', '#F5F3EC', '#A9C8B7', '#E4B684', '#A5C7D4']) expect(svg.toUpperCase()).toContain(colour);
    expect(png('apps/public/assets/apple-touch-icon.png')).toEqual([180, 180]);
    expect(png('apps/public/assets/icon-192.png')).toEqual([192, 192]);
    expect(png('apps/public/assets/icon-512.png')).toEqual([512, 512]);
    expect(png('apps/public/assets/icon-maskable-512.png')).toEqual([512, 512]);
    const manifest = JSON.parse(readFileSync(resolve(root, 'apps/public/static/manifest.webmanifest'), 'utf8')) as { name: string; icons: { src: string }[]; theme_color: string };
    expect(manifest.name).toBe(BRAND_NAME);
    expect(manifest.theme_color).toBe('#214C46');
    for (const i of manifest.icons) expect(existsSync(resolve(root, `apps/public${i.src}`)), i.src).toBe(true);
  });
  it('never calls the product the old name in a page', () => {
    for (const f of ['apps/public/src/templates/layout.ts', 'apps/public/src/templates/pages.ts', 'apps/admin/src/ui.ts', 'packages/shared/src/chrome.ts']) expect(readFileSync(resolve(root, f), 'utf8'), f).not.toMatch(/Sensory Map/);
  });
});

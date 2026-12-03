# Tyne & Sense: brand identity (working name)

**Name:** Tyne & Sense. **Tagline:** Explore the city, your way. The name is **provisional**. A quick conflict check (3 Dec 2026) found no product, charity or business called Tyne & Sense, and no registered domain for it, but "Sense" is also the name of a national deafblind charity and of a Gateshead sensory-loss charity (Sense Ability Matters), so the word plus a place name could be mistaken for either. Before it is adopted for good: a UK Intellectual Property Office trademark search (classes 9, 35, 41, 44, 45, which an automated check could not read), a Charity Commission register search (also blocked to automated reading), and a plain "not affiliated with Sense" line if the name stays. One file holds the name in code: `packages/shared/src/brand.ts`.

## The idea
The Tyne at its most recognisable: the arch of a bridge over the river. Under the arch, the ripples of "sense": a dot (you, here) and a radiating arc. It is calm, geographic and a little warm, and it reads at 16 px.

## Mark, wordmark, icons
- **Mark** (`brandMark()` in `packages/shared/src/brand.ts`; `apps/public/assets/favicon.svg`): a rounded tile in Tyne green; a limestone bridge arch; a sage inner arc; a sandstone dot; a river-blue wave. The colours follow the appearance (light, dark, high contrast, forced colours) through CSS custom properties.
- **Wordmark:** "Tyne & Sense" set in Fraunces 700 (SIL Open Font License), live text beside the mark, never an image.
- **Application icons:** `apple-touch-icon.png` (180), `icon-192.png`, `icon-512.png`, a maskable 512 and `favicon-64.png`, rendered from the same SVG; `manifest.webmanifest` names them.
- **Map pins:** a teardrop in Tyne green with a glyph for the kind of place (book, trees, landmark, cup, bag, house, ticket, train, pin). Selected: larger, with a sandstone ring and an outline, so the state is never colour alone. Overlapping pins become a numbered round marker.

## Palette (starting points, every pair tested in `tests/unit/contrast.test.ts` for light, dark and high contrast)
| Token | Light | Use |
|---|---|---|
| Tyne green | `#214C46` | accent, buttons, pins, the mark's tile |
| Sage | `#A9C8B7` | tags, the mark's inner arc, hills in drawings |
| Limestone | `#F5F3EC` | page |
| Paper | `#FCFBF7` | cards and panels |
| River blue | `#A5C7D4` / soft `#DCEBF1` | water, drawings, quiet information chips |
| Sandstone | `#E4B684` / note `#F3E4CC` | the current page underline, the selected pin ring, notices and banners |
| Ink | `#243630` | text (muted `#475A53`) |
Dark and high-contrast sets are in `apps/public/assets/css/styles.css`. High contrast is black, white and yellow, not a tinted variant.

## Type
Atkinson Hyperlegible (body, controls, labels: designed by the Braille Institute for legibility) with Fraunces (headings and the wordmark only): a warm, slightly bookish serif that gives the product a voice without making the reading text harder. Both are self-hosted and freely licensed; licences are in `apps/public/assets/fonts/`.

## What the brand is not
Clinical, childish, a dashboard, gradient-heavy or decorated with repeated rounded boxes. There are no gradients and no decorative motion. Shapes are plain and the radii small and consistent (10 px for controls, 14 px for panels).

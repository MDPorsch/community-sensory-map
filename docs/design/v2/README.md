# Design prototypes, direction v2 (for approval)

Static pages with **fictional** places, drawn with the application's real shared code (`npm run design:prototype` regenerates them and the screenshots). They are not served by the application and are not the application's frontend. Nothing here is final: every choice is provisional until it has been tried with neurodivergent contributors.

Open these in a browser and resize the window (phone width and desktop width are both designed):

| Page | Shows |
|---|---|
| `home-map.html` | Home, map view: search, Map/List switch, Preferences, selected place over a (mock) map; desktop is list rail plus map |
| `home-list.html` | Home, list view: concise cards |
| `home-preferences.html` | Preferences open (collapsed by default); two choices active |
| `place.html` | A place: what to expect first, six characteristics, one primary action, detail in expandable sections |
| `contribute.html` | Share an experience: one short question, large choices, skip |

`screenshots/` has twelve images (phone 390px and desktop 1280px; dark and high contrast). The map is a clearly labelled mock; tile attribution appears where the real tiles will be. The photo slot on the profile stays empty until there are rights-cleared images (G-28).

Specification: [spec/07-product-direction-v2.md](../../../spec/07-product-direction-v2.md). Decision record: [ADR-0006](../../decisions/ADR-0006-product-direction-v2.md).

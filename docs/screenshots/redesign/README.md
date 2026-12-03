# Redesign screenshots (3 Dec 2026)

All from real Chromium. Two sources:
- **`staging-*`**: the deployed staging site, with the **real Outdoor v4 map** and the 15 real places (the venues' own information; no simulated data; photographs with their credits).
- **everything else**: the **demonstration** (`npm run demo`, local only): the same real places with **simulated** sensory observations, which every page says (banner and wording). The map there is a labelled placeholder because the MapTiler key works only on the staging address. Regenerate with `npm run docs:screenshots:redesign` while `npm run demo` runs.

| File | What it shows |
|---|---|
| `staging-explore-desktop-1440` / `-tablet-768` / `-phone-390` | Explore on the real map at three sizes (the phone shows the preview slot under the map) |
| `staging-profile-photo-phone-390` | A profile with a licensed photograph, its credit and the venue's own information |
| `explore-desktop-1440` / `-1920` | The aligned workspace: toolbar over a list (one third) and map (two thirds) |
| `explore-desktop-preferences-1440` | Preferences open over the workspace; nothing moves |
| `explore-desktop-selected-1440` | A chosen place: the pin is larger and ringed, its card is highlighted and previewed |
| `explore-tablet-768`, `explore-mobile-390`, `explore-mobile-selected-390`, `explore-mobile-list-390` | Stacked layouts; the selected place previewed under the map; the list view |
| `explore-dark-1440`, `explore-contrast-1440`, `profile-dark-1440` | Dark and high-contrast appearances |
| `explore-empty-search-1440` | The no-match state |
| `profile-desktop-1440`, `profile-mobile-390`, `profile-venue-only-1440` | Understand: rows with words and dots, by time of day, quiet space and good to know; a place with venue information only |
| `share-desktop-1440`, `share-mobile-390`, `share-error-1440`, `share-confirmation-1440` | Share: rating tiles, an error next to its field, the confirmation with its three steps |
| `team-todo-1440`, `team-queue-1440`, `team-places-1440`, `team-todo-mobile-390` | The team area, in the same shell |
| `ALIGNMENT.md` | Measured rectangles at nine widths: top and bottom edges, gap, proportion, shared edges, overflow |

The full nine-width, three-appearance matrix is produced into `.wrangler/screenshots-matrix` (git-ignored). A person should review it: automated checks do not judge composition.

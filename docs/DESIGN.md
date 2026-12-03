# Visual direction: what the research said and what we built

Research (3 Dec 2026, bounded; sources that could not be read are named). The product is for neurodivergent people, so the question was never "how do we make this attractive" but "what makes a map of sensory information calm to use".

## What was read, and what it taught
- **W3C cognitive accessibility guide** (read in part; some sections only as summaries): every region says what it is; the same thing looks the same everywhere; five or fewer main choices per screen; short critical paths; errors next to the field, in plain words, keeping what was typed; no change of content or layout unless the user asks; no pop-ups that must be dismissed. Applied: one heading per region, one button family, one card structure, preferences that open over the page and move nothing, a map that never moves by itself, a confirmation that says what happens next.
- **National Autistic Society, accessible environments** (read in full): sensory conditions are individual ("many", not "all"); publish quieter and busier times; show where quiet spaces are; a sensory map or story before the visit. Applied: time-of-day columns, a quiet-space callout on every profile, venue-published quiet hours shown as published, no single "good for you" score.
- **SoundPrint** (home page and decibel guide, text only; layout and colour could not be seen): bands with a plain meaning, averages stated as not guarantees, quiet lists; but numbers with little meaning, no time of day, and public nomination and complaint counts that put social pressure on venues. Applied: words first, no decibel-style numbers, no scoring of venues, no pressure mechanics.
- **AccessNow** (home page only; the map is a JavaScript app that could not be read): a single search and filter entry point and plain category names are helpful; slogan-heavy sections and repeated calls to action are dense. Applied: no marketing homepage; one search, one preferences panel.
- **Historic England sensory-map guidance** and **Apple's maps guidance**: both refused automated reading (HTTP 403, and a page that needs JavaScript), so nothing is claimed from them. Apple Maps and MapTiler Outdoor informed the cartographic choice by looking, not by documentation: restrained colour, clear water and parks, labels that stay legible.
- **MapTiler Outdoor v4**: a topographic style with parks, paths, water, contours and relief that shows the Tyne gorge, the bridges and the hills of Gateshead (see MAPPING.md).

## The design, in six decisions
1. **Open straight into the map.** One workspace: a toolbar (heading, search, Map | List, Preferences) over a list panel (a third) and a map panel (two thirds) that share top and bottom edges and one corner radius. The list scrolls inside its panel; the map never resizes with the results.
2. **Words first, dots second.** Every characteristic is a row: icon, the phrase, the range in words when visits differ ("from quiet to loud"), and five dots showing which levels were recorded. Never a bar, a star, a percentage or a red-to-green scale; the page reads fully with the dots ignored.
3. **One card structure.** Kind of place and name, three fixed rows (sound, light, crowds), quiet space where known, one note, one evidence line, one action. Long phrases wrap inside their row.
4. **A profile with a hierarchy.** Photograph (or a labelled drawing), identity and the single primary action; then What to expect, How it feels, By time of day; quiet space and good-to-know beside; method, history and distributions under disclosure.
5. **A form that is easy.** Large tiles with the level's name and its dot, "Not sure" always available, every question optional; a confirmation that shows the three steps (sent, checked by a person, shown on the page).
6. **One shell.** The same banner, header, grid, tokens, buttons, focus rings and footer on the public site and in the team area, built once in `packages/shared/src/chrome.ts`.

## What is not claimed
Automated tests (axe, geometry, contrast arithmetic) do not establish cognitive accessibility or WCAG conformance. Human co-design, screen-reader and real-device testing, and review with neurodivergent contributors have not happened.

# Testing with people: accessibility and co-design

**Status: not started.** Sessions and participants are arranged by the project team and the partner organisation, not by me. Nothing automated counts as accessibility testing with people, and **no conformance claim (WCAG or otherwise) is made or implied**: automated checks (axe, keyboard, reflow, contrast arithmetic) find a class of faults early; they cannot tell us whether the map is calm, clear or usable for the people it is for.

## What is ready for the sessions

- **A staging site with real places on a real map** (see [STAGING.md](STAGING.md)): fifteen real places in Newcastle and Gateshead showing only what each venue itself publishes (nothing has been assessed; see [PILOT_PLACES.md](PILOT_PLACES.md)), with a "Test version" banner that says so. Until staging exists, `npm run preview` runs the same thing on one computer (fictional places, placeholder map).
- Three things a **visitor** can do: *Explore* (map, list, search, Preferences), *Understand* (a place page in plain words), *Share* (only if you approve sharing on staging, D4 in STAGING.md). Plus *Suggest a place* and *Tell us what is wrong*.
- Three things a **charity representative** can do alone: add a place, record an assessment, moderate a visitor's experience. The way in to each is checked automatically (`tests/e2e/first-time-staff.spec.ts`): two or three clicks from the first screen.
- Design choices that are **deliberately provisional until co-design** (owner decisions, spec/07): the colour palette and the three appearances; the wording ("Recorded as", "Often reported as", "Reported as"); what a card shows (Sound, Lighting, Crowds, one evidence line, one note); the base-map style; the icons and the 1 to 5 anchor sentences; the shape of the share form; no photographs.

## Visitor tasks (about 25 minutes)

Read these out; do not explain the screen. Note where the person hesitates, what they say, and what they do instead.

| # | Task | A good sign | Watch for |
|---|---|---|---|
| 1 | "Find a place that is likely to be quiet in the morning." | Uses the map, list or Preferences without help | Hunting for a way to filter; reading "Quiet" as "good" |
| 2 | "Open one and tell me what you would expect if you went." | Can say it back in their own words | Not trusting it; confusion about "Recorded as" versus "Reported as"; missing the quiet space |
| 3 | "Is there anywhere to take a break there?" | Finds the quiet space line, and understands "not yet known" | Reading "not known" as "no" |
| 4 | "Change how the page looks so it is comfortable for you." | Finds Appearance and Preferences | Not finding it; colours or contrast that are not comfortable |
| 5 | (if sharing is on) "You visited yesterday. Tell us about it." | Finishes in under a minute, skipping questions without worry | Feeling forced to answer; worrying about being identified |
| 6 | "A place you know is missing. Tell us." | Finds *Suggest it* | Not finding it |

Ask at the end, and write the answers down as said: What felt calm? What felt busy? Was anything confusing, too long or too much? Was anything missing? Would you use this? What would make you trust it more?

## Charity representative tasks (about 30 minutes, one person at a time, no help)

1. Add a place ("Fictional Test Cafe, 5 Example Street") and say what you think happens next.
2. As an assessor, record an assessment of a place you choose.
3. As a reviewer, open what is waiting, decide about one visitor's experience, and tell me what will happen when you press the button.
4. Find where to pause visitor sharing, and where to download the data. (Do not press pause on a shared staging site.)

Record: did they finish alone, how long, every wrong turn, every moment they asked a question, and whether they could say what the screen would do before pressing. A task passes only if they finish **and** can say what happened. Anything they could not do without help is a defect, not "training".

## Accessibility testing by people (run by someone who uses the assistive technology daily where possible)

| Check | How |
|---|---|
| Screen reader, phone | VoiceOver on iPhone (Safari); TalkBack on Android (Chrome): Explore, a place page, the share form, Suggest a place |
| Screen reader, computer | VoiceOver on macOS (Safari); NVDA on Windows (Firefox and Chrome): same pages, and the whole team area |
| Keyboard only | No mouse: reach every control, see focus, never get stuck, Escape closes the menu, the map is skippable |
| Zoom and text size | Browser zoom to 200% and 400%; large system text; no content lost or overlapping |
| Contrast and colour | Dark appearance, High contrast, the system's forced-colours or increased-contrast setting; colour-blind simulation on the map and the 1 to 5 scale |
| Motion and attention | Reduced-motion setting; is anything moving, flashing or auto-updating? |
| Cognitive load | Plain language, one thing at a time, predictable layout: ask rather than assume |
| Real devices | At least one iPhone, one Android phone, one tablet; a slow connection |

Report each finding as: *where* (page and step), *what happened*, *what you expected*, *how much it mattered* (stopped me / slowed me / annoyed me), *device and assistive technology*. I will turn each into a fix or a recorded decision, and re-run the automated tests so it cannot come back.

## Ground rules

- **Participants, consent and dates are for the project team and partner** to arrange; I have not contacted anyone and will not. Check the partner's ethics and safeguarding position first (owner gates A5, A8, A13).
- The site collects no names or accounts and stores nothing in the browser except the appearance choice. Keep your own session notes **without names**, and store them privately.
- Test only on staging or the local preview. Staging shows real venues' own published information, not assessments: never present it as an assessment of any place, and never ask people to share a real experience of a real place during a session (sending is switched off). Moderation and rating rehearsals use the made-up places in the local preview.
- People are testing the site, not being tested. Stop whenever they want to.

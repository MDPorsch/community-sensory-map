// THE PILOT PLACES: fifteen real places in Newcastle upon Tyne and Gateshead, for the staging site (owner decision, 2 Dec 2026).
//
// What this file is: the venue's OWN published information, paraphrased, with the page it came from and the day it was read.
// What it is not: an assessment. There are no ratings, visits, visitor reports, reviewers, approvals, ticks for "officially
// verified" or invented closures here, and nothing is copied from a venue's pages or photographs. A fact the venue did not
// publish stays "not confirmed" (unknown), never "absent". A published description is never turned into a number.
//
// Where facts come from (see docs/PILOT_PLACES.md, generated from this file):
//  - sensory guidance, quiet space, facilities: the venue's or operator's own pages, read on PILOT_CHECKED_ON;
//  - coordinates: OpenStreetMap contributors (ODbL; the map already shows the attribution), at the building or site centre or,
//    where OpenStreetMap marks the main entrance, at that entrance, cross-checked against the postcode's position from
//    postcodes.io (open data derived from OS/ONS data, OGL) to catch a wrong point;
//  - three pages refused automated reading (HTTP 403): those places carry only their identity and a link, and say so.
// The fictional places that exercise the moderation queue, conflicting ratings and stale evidence live apart, in
// fictional-dataset.ts, and are never mixed into these.
import { FACILITY_IDS } from '../../packages/shared/src/framework.ts';
import type { FacilityId, FacilityStatus, LocationCategory } from '../../packages/shared/src/framework.ts';
import type { FixtureSet, Row } from '../../tests/fixtures/index.ts';

/** The day every sourced statement below was read. */
// (Read in the evening of 1 December in New York, which was 2 December in the pilot's own time zone, Europe/London.)
export const PILOT_CHECKED_ON = '2026-12-02';

export interface PilotFacility {
  status: Exclude<FacilityStatus, 'unknown'> | 'unknown';
  /** Plain, short, our own words (at most 300 characters). */
  detail: string;
}

export interface PilotPlace {
  key: string;
  /** The name as the venue shows it (or as agreed with the owner where the venue shows another). */
  name: string;
  /** Street, town and postcode, as published; the postcode is also the one the position is cross-checked against. */
  address: string;
  postcode: string;
  category: LocationCategory;
  longitude: number;
  latitude: number;
  /** Where the point comes from, and how exact it is. */
  position: { basis: string; precision: 'entrance' | 'building' | 'site' };
  /** The postcode's own position (postcodes.io), used to check the point is in the right place. */
  postcodeAt: readonly [longitude: number, latitude: number];
  /** The venue's own page, shown to visitors. Null where we do not link one. */
  venueUrl: string | null;
  /** True only where this page was actually read on PILOT_CHECKED_ON (then visitors are told when). */
  venueRead: boolean;
  /** What the venue says, in our words. Never a rating. At most 700 characters. */
  summary: string;
  refuge: { status: FacilityStatus; note: string };
  facilities: Partial<Record<FacilityId, PilotFacility>>;
  /** Every page that supports something above, and what it supports. */
  sources: readonly { url: string; supports: string }[];
  /** Pages we tried and could not read, and why. */
  unreadable: readonly { url: string; why: string }[];
  /** What the venue did not publish, or we could not confirm. */
  gaps: readonly string[];
}

const F = (status: PilotFacility['status'], detail = ''): PilotFacility => ({ status, detail });
const REFUSED = 'The site refused automated reading (HTTP 403).';

export const PILOT_PLACES: readonly PilotPlace[] = [
  {
    key: 'city-library', name: 'Newcastle City Library', address: '33 New Bridge Street West, Newcastle upon Tyne NE1 8AX', postcode: 'NE1 8AX', category: 'library',
    longitude: -1.61039, latitude: 54.97493, position: { basis: 'OpenStreetMap way 145633684 (the library building), centre', precision: 'building' }, postcodeAt: [-1.61045, 54.974999],
    venueUrl: 'https://newcastle.gov.uk/services/libraries-culture/your-libraries/city-library-community-hub/city-library-autism-friendly', venueRead: true,
    summary: 'The council publishes an autism-friendly guide for this library. It says the building can be noisy when many people are in, and suggests trying different times. A Calm Zone is listed on level 3, and there is a café on level 2. Toilets are on every floor. The level 2 entrance may close in strong wind, and level 1 stays open.',
    refuge: { status: 'present', note: 'A Calm Zone is listed on level 3 in the library\'s autism-friendly guide. Conditions for using it are not published.' },
    facilities: { standard_toilet: F('present', 'Toilets are on every floor and open to all visitors.'), step_free: F('unknown', 'Automatic doors on levels 1 and 2 and glass lifts are mentioned, but step-free access is not stated.') },
    sources: [
      { url: 'https://newcastle.gov.uk/services/libraries-culture/your-libraries/city-library-community-hub/city-library-autism-friendly', supports: 'sensory guidance, Calm Zone, toilets, entrance notice' },
      { url: 'https://new.newcastle.gov.uk/libraries/find-library/city-library', supports: 'name and address (33 New Bridge Street West, NE1 8AX); says the libraries are autism friendly' },
    ],
    unreadable: [],
    gaps: ['Accessible toilet, baby changing, seating, assistance dogs, headphones, staff training and quiet hours are not published on the pages read.', 'The conditions for using the Calm Zone are not published.'],
  },
  {
    key: 'laing', name: 'Laing Art Gallery', address: 'New Bridge Street, Newcastle upon Tyne NE1 8AG', postcode: 'NE1 8AG', category: 'museum_gallery',
    longitude: -1.60948, latitude: 54.97503, position: { basis: 'OpenStreetMap way 145633689 (the gallery building), centre', precision: 'building' }, postcodeAt: [-1.60931, 54.97496],
    venueUrl: 'https://www.northeastmuseums.org.uk/laing/visit/access-information', venueRead: true,
    summary: 'The gallery publishes a downloadable access map covering light, noise, smells, temperature, seating and toilets. It says the gallery is usually quieter from 2.30pm to 4.30pm, that light levels are generally good with some darker areas to protect artworks, and that one gallery has a sound and light display. Gallery screens have captions or subtitles. The page was last updated in January 2026.',
    refuge: { status: 'unknown', note: '' },
    facilities: {
      accessible_toilet: F('present', 'On the ground and first floors.'),
      standard_toilet: F('present', 'A lower ground floor toilet near the shop, and male and female toilets on the ground floor.'),
      baby_change: F('present', 'In all accessible toilets.'),
      seating: F('present', 'Sofas, benches and chairs in the galleries, and portable stools on the ground and first floors.'),
      step_free: F('present', 'Level entrance and lifts to the ground and first floors. The Barbour Watercolour Gallery entrance is by stairs; a lift is available on request.'),
      assistance_dogs: F('present', 'Welcome if clearly identifiable by a labelled harness or collar. Reception can provide water.'),
    },
    sources: [{ url: 'https://www.northeastmuseums.org.uk/laing/visit/access-information', supports: 'summary, facilities, address' }],
    unreadable: [],
    gaps: ['No quiet space, ear defenders, headphones, staff training or relaxed sessions are published (the 2.30pm to 4.30pm note is a usually-quieter time, not a session).', 'The page is dated January 2026.'],
  },
  {
    key: 'great-north-museum', name: 'Great North Museum: Hancock', address: 'Barras Bridge, Newcastle upon Tyne NE2 4PT', postcode: 'NE2 4PT', category: 'museum_gallery',
    longitude: -1.61306, latitude: 54.98028, position: { basis: 'OpenStreetMap node 5641807058, the main entrance as mapped by OpenStreetMap contributors (the museum building is way 62084004)', precision: 'entrance' }, postcodeAt: [-1.613147, 54.980507],
    venueUrl: 'https://www.northeastmuseums.org.uk/greatnorthmuseum/visit-us/access-information', venueRead: true,
    summary: 'The museum offers a video tour showing its soundscapes, lighting changes and sensory spaces, and lends sensory bags and adult and child ear defenders from the front desk. It suggests avoiding weekday school peaks, 10am to 2.30pm in term time. There is no dedicated quiet room; a sensory pod is being tried in one gallery. Relaxed openings are advertised on some school-holiday dates. The page was last updated in June 2026.',
    refuge: { status: 'unknown', note: 'The venue lists no dedicated quiet room. A sensory pod is being tried in the Ice Age to Iron Age gallery.' },
    facilities: {
      accessible_toilet: F('present', 'On the ground, first and second floors. The rear ground-floor one has a shower with a seat and an adult changing table.'),
      seating: F('present', 'Benches at the entrance and in several galleries, café seating, and a portable folding seat and stools on request.'),
      step_free: F('present', 'A level ramp, a platform lift and lifts to all floors.'),
      quiet_hours: F('present', 'Relaxed, autism-friendly openings run on some school-holiday dates and are advertised under What\'s On. None were listed on the day it was checked.'),
      assistance_dogs: F('present', 'Welcome. Reception can provide water.'),
      headphones_ok: F('present', 'Visitors are encouraged to bring their own support items such as ear defenders, and ear defenders can be borrowed from the front desk.'),
    },
    sources: [
      { url: 'https://www.northeastmuseums.org.uk/greatnorthmuseum/visit-us/access-information', supports: 'summary, quiet space, facilities, address' },
      { url: 'https://www.northeastmuseums.org.uk/greatnorthmuseum/whats-on', supports: 'no relaxed opening listed on the day checked' },
    ],
    unreadable: [],
    gaps: ['Standard toilets and baby changing are not published (only an adult changing table is).', 'Staff training is not published.', 'Dates and times of relaxed openings are not published.'],
  },
  {
    key: 'discovery-museum', name: 'Discovery Museum', address: 'Blandford Square, Newcastle upon Tyne NE1 4JA', postcode: 'NE1 4JA', category: 'museum_gallery',
    longitude: -1.62451, latitude: 54.96945, position: { basis: 'OpenStreetMap node 10695413657, the main entrance as mapped by OpenStreetMap contributors (the museum is node 10695413646)', precision: 'entrance' }, postcodeAt: [-1.624768, 54.969149],
    venueUrl: 'https://www.northeastmuseums.org.uk/discoverymuseum/visit/access-information', venueRead: true,
    summary: 'The museum publishes a visitor map covering lighting, noise, smells, temperature, seating and toilets, and a visual story of what to expect. It says displays with audio points can make galleries noisy, the Newcastle Story gallery is dark and sometimes noisy, and the second-floor café can be busy and noisy. When checked, roof repairs meant scaffolding outside, possible noise and a changed entry route.',
    refuge: { status: 'unknown', note: '' },
    facilities: {
      accessible_toilet: F('present', 'On the ground, second and fourth floors (the visual story lists ground and second). A Changing Places toilet is on the ground floor; ask the Welcome Desk for a RADAR key.'),
      standard_toilet: F('present', 'On the ground, second and fourth floors.'),
      baby_change: F('present', 'In standard and accessible toilets on the ground, second and fourth floors.'),
      seating: F('present', 'Listed floor by floor on the access page.'),
      step_free: F('present', 'Main entrance on Blandford Square and two lifts. Lifts may occasionally be out of action; a lift to the upper Turbinia area was reported broken when checked.'),
      assistance_dogs: F('present', 'Welcome throughout.'),
    },
    sources: [
      { url: 'https://www.northeastmuseums.org.uk/discoverymuseum/visit/access-information', supports: 'summary, facilities, address, roof-repair notice (page updated October 2026)' },
      { url: 'https://www.northeastmuseums.org.uk/discoverymuseum/visit/visual-story', supports: 'gallery descriptions (page updated August 2026)' },
    ],
    unreadable: [],
    gaps: ['No quiet space, quiet hours, ear defenders or headphones are published.', 'The two pages differ on which floors have accessible toilets.', 'Staff training is not published.'],
  },
  {
    key: 'eldon-square', name: 'Eldon Square', address: 'Eldon Square, Percy Street, Newcastle upon Tyne NE1 7JB', postcode: 'NE1 7JB', category: 'shopping',
    longitude: -1.61519, latitude: 54.97402, position: { basis: 'OpenStreetMap way 211661633 (Eldon Square Shopping Centre), centre', precision: 'building' }, postcodeAt: [-1.616704, 54.974525],
    venueUrl: 'https://eldonsquare.co.uk/visit-eldon/', venueRead: true,
    summary: 'Sensory bags (fidget toys, ear defenders, egg timers), made with the North East Autism Society, can be hired for a £20 refundable cash deposit and cannot be reserved by phone. Quiet hours run on Wednesday, Friday and Saturday 9am to 10am and Sunday 11am to 12 noon; the centre says it will lower music and dim lights where possible. An autism-friendly guide is linked. Some toilet facilities were noted as temporarily out of order when checked.',
    refuge: { status: 'unknown', note: '' },
    facilities: {
      accessible_toilet: F('present', 'A RADAR key is needed. One location was noted as temporarily out of order when checked.'),
      standard_toilet: F('present', 'Main toilets and others across the centre.'),
      baby_change: F('present', 'A family room on St Andrew\'s Way and other locations.'),
      step_free: F('present', 'Lifts are listed, and 17 of the 21 entrances are described as wheelchair accessible.'),
      quiet_hours: F('present', 'Wednesday, Friday and Saturday 9am to 10am, Sunday 11am to 12 noon, run with the North East Autism Society. None are published for Monday, Tuesday or Thursday.'),
      staff_awareness: F('unknown', 'Staff are described as trained in the autism-friendly guide section, but the training is not named.'),
      assistance_dogs: F('present', 'Well-behaved dogs on a lead are welcome in the centre; a list shows stores that allow service dogs only.'),
      headphones_ok: F('present', 'Ear defenders are included in the hire sensory bags.'),
    },
    sources: [
      { url: 'https://eldonsquare.co.uk/visit-eldon/', supports: 'summary, quiet hours, sensory bags, facilities' },
      { url: 'https://eldonsquare.co.uk/contact-us/', supports: 'name and address (Percy Street, NE1 7JB)' },
    ],
    unreadable: [],
    gaps: ['Seating and any quiet space are not published.', 'It is a large centre with many entrances, so the point is the centre of the building, not an entrance.', 'The visit page still showed an old event notice (5 July) and some temporary notices when checked.'],
  },
  {
    key: 'grainger-market', name: 'Grainger Market', address: 'Grainger Street, Newcastle upon Tyne NE1 5QQ', postcode: 'NE1 5QQ', category: 'shopping',
    longitude: -1.61494, latitude: 54.97282, position: { basis: 'OpenStreetMap way 142322455 (the market building), centre', precision: 'building' }, postcodeAt: [-1.614768, 54.972766],
    venueUrl: 'https://ourgraingermarket.co.uk/visit', venueRead: true,
    summary: 'The market\'s visit page gives its address and opening times but publishes no sensory, quiet-space or accessibility information for the building. Its pages disagree about Sunday opening, so check with the market before you go.',
    refuge: { status: 'unknown', note: '' },
    facilities: {},
    sources: [
      { url: 'https://ourgraingermarket.co.uk/visit', supports: 'name, address (NE1 5QQ), the Sunday opening inconsistency' },
      { url: 'https://ourgraingermarket.co.uk/accessibility-statement', supports: 'confirms it covers the website only, not the building' },
    ],
    unreadable: [],
    gaps: ['No sensory guidance, quiet space, quiet hours or facilities are published for the building.', 'The venue publishes NE1 5QQ; the brief gave NE1 5AE (also a Grainger Street postcode). The published one is used.'],
  },
  {
    key: 'central-station', name: 'Newcastle Central Station', address: 'Neville Street, Newcastle upon Tyne NE1 5DL', postcode: 'NE1 5DL', category: 'transport',
    longitude: -1.61605, latitude: 54.96834, position: { basis: 'OpenStreetMap node 195885858 (the railway station), as placed by OpenStreetMap contributors', precision: 'building' }, postcodeAt: [-1.617163, 54.968856],
    venueUrl: 'https://www.nationalrail.co.uk/stations/newcastle/', venueRead: true,
    summary: 'National Rail lists an induction loop, Passenger Assistance meeting points, an accessible toilet, a Changing Places toilet, a sheltered waiting area and lifts. Staff help is listed from 04:00 to 00:15 on weekdays, 04:00 to 23:30 on Saturdays and 07:00 to 00:15 on Sundays. It gives no sound, light, crowd or quiet-space guidance, and says only that events and disruption can change how busy the station is.',
    refuge: { status: 'unknown', note: '' },
    facilities: {
      accessible_toilet: F('present', 'Listed, with a separate Changing Places toilet.'),
      standard_toilet: F('present', 'Listed, with no detail.'),
      baby_change: F('present', 'Listed, with no location given.'),
      seating: F('present', 'A seating area and a sheltered waiting area are listed.'),
      step_free: F('present', 'Listed as step-free category B2 (National Rail\'s own category): some step-free access to all platforms. Lifts are listed.'),
    },
    sources: [{ url: 'https://www.nationalrail.co.uk/stations/newcastle/', supports: 'summary, facilities, address (the page calls the station "Newcastle")' }],
    unreadable: [],
    gaps: ['No quiet space, quiet hours, sensory guidance, staff training or assistance-dog information is published.', 'The page shows no update date.'],
  },
  {
    key: 'exhibition-park', name: 'Exhibition Park', address: 'Exhibition Park, Newcastle upon Tyne NE2 4PZ', postcode: 'NE2 4PZ', category: 'park_garden',
    longitude: -1.61555, latitude: 54.98476, position: { basis: 'OpenStreetMap way 521826228 (the park), centre', precision: 'site' }, postcodeAt: [-1.616482, 54.986395],
    venueUrl: 'https://new.newcastle.gov.uk/parks-and-allotments/directory-parks-newcastle/exhibition-park', venueRead: true,
    summary: 'The council\'s page says the park hosts festivals and sporting events through the year, a Parkrun starts every Saturday at 9am, and the Palace of the Arts venue on site holds up to 800 people. It lists a play area, skatepark, outdoor gym, lake and open lawns, and says the footpaths suit prams and wheelchairs. It gives no guidance on sound, light, crowds or quieter areas.',
    refuge: { status: 'unknown', note: '' },
    facilities: {
      standard_toilet: F('present', 'In the Wylam Brewery building in the Palace of the Arts. Opening times are not given.'),
      step_free: F('present', 'The council says the footpath network suits prams and wheelchairs.'),
    },
    sources: [{ url: 'https://new.newcastle.gov.uk/parks-and-allotments/directory-parks-newcastle/exhibition-park', supports: 'summary, facilities, address' }],
    unreadable: [],
    gaps: ['No quiet area, accessible toilet, baby changing, seating, dog rules or staff information is published.', 'The page shows no update date, and its address block does not name a street (Claremont Road, from the brief, is not on it).'],
  },
  {
    key: 'life-science-centre', name: 'Life Science Centre', address: 'Times Square, Newcastle upon Tyne NE1 4EP', postcode: 'NE1 4EP', category: 'museum_gallery',
    longitude: -1.62076, latitude: 54.96735, position: { basis: 'OpenStreetMap node 5353205878, the main entrance as mapped by OpenStreetMap contributors (the building, mapped as "Centre for Life", is way 60200995)', precision: 'entrance' }, postcodeAt: [-1.620548, 54.967662],
    venueUrl: 'https://www.life.org.uk/visit/accessibility/', venueRead: false,
    summary: 'The venue\'s published accessibility and sensory information has not been added yet, because its website could not be read automatically. Please use the venue\'s own page.',
    refuge: { status: 'unknown', note: '' },
    facilities: {},
    sources: [{ url: 'https://www.openstreetmap.org/way/60200995', supports: 'address (Times Square, NE1 4EP) and position; OpenStreetMap contributors, ODbL' }],
    unreadable: [{ url: 'https://www.life.org.uk/visit/accessibility/', why: REFUSED }],
    gaps: ['Everything about sensory guidance, quiet space and facilities is unconfirmed: the venue\'s pages could not be read.', 'The address is from OpenStreetMap, not from the venue.', 'OpenStreetMap maps the building as "Centre for Life"; "Life Science Centre" is the name agreed with the owner.'],
  },
  {
    key: 'baltic', name: 'Baltic Centre for Contemporary Art', address: 'Gateshead Quays, South Shore Road, Gateshead NE8 3BA', postcode: 'NE8 3BA', category: 'museum_gallery',
    longitude: -1.59856, latitude: 54.96918, position: { basis: 'OpenStreetMap node 7934040053, the main entrance as mapped by OpenStreetMap contributors (the BALTIC building is way 31870028)', precision: 'entrance' }, postcodeAt: [-1.598072, 54.969235],
    venueUrl: 'https://baltic.art/plan-your-visit/supporting-your-access-needs/', venueRead: true,
    summary: 'Sensory bags (ear defenders, sensory toys, small games and tactile objects) can be asked for from staff, and a free drop-in Sensory Room is open Wednesday to Sunday, 10am to 6pm. A quiet space is also listed as available on request. The shop plays moderate background music that staff can switch off. An accessibility guide and a visual story are linked from the page. Sound, light and crowd levels in the galleries are not published.',
    refuge: { status: 'present', note: 'The Sensory Room is a free, drop-in quiet space (Wednesday to Sunday, 10am to 6pm). A quiet space is also listed as available on request.' },
    facilities: {
      accessible_toilet: F('present', 'On all floors except Level 5.'),
      standard_toilet: F('present', 'Male and female toilets on the ground floor, and toilets on every floor except Level 5.'),
      baby_change: F('present', 'Ground floor, Level 1 and Level 2, plus family toilets on Levels 2 to 4.'),
      seating: F('unknown', 'A sofa is listed in the Sensory Room; seating in the galleries is not described.'),
      step_free: F('present', 'A level-access entrance on South Shore Road and lifts to all floors.'),
      staff_awareness: F('present', 'Some staff have introductory BSL training and some are Dementia Friends. Autism or disability training is not stated.'),
      assistance_dogs: F('present', 'Trained, uniformed assistance dogs are welcome, with water bowls on request. Other pets are not admitted.'),
      headphones_ok: F('present', 'Ear defenders are in the sensory bags; ask the Baltic Crew.'),
    },
    sources: [
      { url: 'https://baltic.art/plan-your-visit/supporting-your-access-needs/', supports: 'summary, facilities, address' },
      { url: 'https://baltic.art/experience-your-baltic/sensory-room/', supports: 'Sensory Room, sensory bags, opening days' },
    ],
    unreadable: [],
    gaps: ['The accessibility guide (PDF) and the visual story were linked but not read.', 'Quiet hours and gallery sound, light and crowd levels are not published on the pages read.', 'The page shows no update date.'],
  },
  {
    key: 'glasshouse', name: 'The Glasshouse International Centre for Music', address: 'St Mary\'s Square, Gateshead Quays, Gateshead NE8 2JR', postcode: 'NE8 2JR', category: 'leisure',
    longitude: -1.60208, latitude: 54.96771, position: { basis: 'OpenStreetMap way 36971484 (the building), centre', precision: 'building' }, postcodeAt: [-1.602023, 54.967729],
    venueUrl: 'https://theglasshouseicm.org/your-visit/access-information/', venueRead: true,
    summary: 'A sign goes up outside when a show uses strobe or haze, though artists sometimes confirm only on the day. Ear plugs or ear defenders can be requested from the Customer Experience Team or Box Office, and staff can seat ticket-holders before the public on concert days to avoid queues. The venue holds relaxed performances through the year (house lights stay on, doors stay open, no interval, loud noises announced), with a chill-out room nearby on those days. Dates are not on the page.',
    refuge: { status: 'unknown', note: 'A chill-out room is available during relaxed performances only. Staff can direct visitors who feel overwhelmed to the Customer Experience Team.' },
    facilities: {
      accessible_toilet: F('present', 'On every floor; some have changing tables, hoists and showers.'),
      standard_toilet: F('present', 'Male and female toilets on every level, plus gender-neutral toilets on the Concourse.'),
      seating: F('present', 'Sage One seats are 46cm wide with fixed armrests; Sage Two seats are 52cm wide, with fixed armrests on most. The Concourse has varied seating.'),
      step_free: F('present', 'Both entrances and the whole building are described as step-free.'),
      quiet_hours: F('present', 'Relaxed performances through the year. Dates and frequency are not on the access page.'),
      assistance_dogs: F('present', 'Welcome. Dogs must behave, toilet only in the designated area and wear a high-visibility jacket in performance spaces.'),
      headphones_ok: F('present', 'Ear plugs or over-head ear defenders can be requested from staff. Loan terms are not published.'),
    },
    sources: [{ url: 'https://theglasshouseicm.org/your-visit/access-information/', supports: 'summary, quiet space, facilities, address' }],
    unreadable: [],
    gaps: ['Baby changing is not published as a separate facility, and staff awareness training is not published.', 'There is no visual or sensory guide link on the page, and it shows no update date.'],
  },
  {
    key: 'gateshead-central-library', name: 'Gateshead Central Library', address: 'Prince Consort Road, Gateshead NE8 4LN', postcode: 'NE8 4LN', category: 'library',
    longitude: -1.60217, latitude: 54.95119, position: { basis: 'OpenStreetMap node 12709756788, the main entrance as mapped by OpenStreetMap contributors (the library is node 1837480690)', precision: 'entrance' }, postcodeAt: [-1.601312, 54.951192],
    venueUrl: 'https://www.gateshead.gov.uk/article/9037/Gateshead-Central-Library', venueRead: false,
    summary: 'The venue\'s published accessibility and sensory information has not been added yet, because its website could not be read automatically. Please use the venue\'s own page.',
    refuge: { status: 'unknown', note: '' },
    facilities: {},
    sources: [{ url: 'https://www.openstreetmap.org/node/1837480690', supports: 'name, address (Prince Consort Road, NE8 4LN) and position; OpenStreetMap contributors, ODbL' }],
    unreadable: [{ url: 'https://www.gateshead.gov.uk/article/9037/Gateshead-Central-Library', why: REFUSED }],
    gaps: ['Everything about sensory guidance, quiet space and facilities is unconfirmed: the council page could not be read.', 'The address is the owner\'s, matched to OpenStreetMap and the postcode, not read from the council page.'],
  },
  {
    key: 'saltwell-park', name: 'Saltwell Park', address: 'East Park Road, Gateshead NE9 5AX', postcode: 'NE9 5AX', category: 'park_garden',
    longitude: -1.60476, latitude: 54.94413, position: { basis: 'OpenStreetMap way 33624997 (the park), centre', precision: 'site' }, postcodeAt: [-1.601226, 54.945693],
    venueUrl: null, venueRead: false,
    summary: 'The Friends of Saltwell Park, a volunteer group, list a lake, play areas, a bandstand, a maze, a Japanese Garden, a Garden of Reflection and toilets with changing places facilities, but give no guidance on sound, crowds or quiet areas. The Gateshead Council page for the park could not be read.',
    refuge: { status: 'unknown', note: '' },
    facilities: {},
    sources: [{ url: 'https://www.friendsofsaltwellpark.co.uk/park-information', supports: 'address, the features listed in the summary (a volunteer group\'s page, not the council\'s)' }],
    unreadable: [{ url: 'https://www.gateshead.gov.uk/article/6621/Getting-to-Saltwell-Park', why: REFUSED }],
    gaps: ['No council guidance was read, so no facility is confirmed here, and no link to the venue is shown.', 'No sound, light, crowd, quiet-area or accessible-path information is published on the page read, which shows no date.'],
  },
  {
    key: 'gateshead-interchange', name: 'Gateshead Interchange', address: 'West Street, Gateshead NE8 1EB', postcode: 'NE8 1EB', category: 'transport',
    longitude: -1.60441, latitude: 54.96172, position: { basis: 'OpenStreetMap node 4523836161 (Gateshead Metro station, the station the guidance is for; the bus station is way 302832230)', precision: 'site' }, postcodeAt: [-1.605292, 54.960839],
    venueUrl: 'https://www.travelnortheast.uk/ways-to-travel/metro/metro-stations/gateshead/', venueRead: true,
    summary: 'The Metro station here is called "Gateshead" on Metro\'s page. It lists step-free access to all platforms, a ramped West Street entrance, and a lift and escalator between the bus and ticket concourses; two entrances are stairs only. Staff are present only intermittently. Metro lists Help Points at stations, a Travel Assist service bookable up to four hours ahead, and an autism-friendly guide. No sound, light, crowd or quiet-space information is published.',
    refuge: { status: 'unknown', note: '' },
    facilities: { step_free: F('present', 'Step-free to all platforms, a ramped West Street entrance, and a lift and escalator between the bus and ticket concourses. Two entrances are stairs only.') },
    sources: [
      { url: 'https://www.travelnortheast.uk/ways-to-travel/metro/metro-stations/gateshead/', supports: 'summary, step-free access, address (West Street, NE8 1EB)' },
      { url: 'https://travelnortheast.uk/ways-to-travel/metro/information/accessibility/', supports: 'Metro-wide Help Points, Travel Assist and the autism-friendly guide' },
    ],
    unreadable: [],
    gaps: ['The guidance is for the Metro station; the bus station is not covered.', 'Toilets, seating, baby changing, staff training and assistance-dog information are not published, and the pages show no update date.'],
  },
  {
    key: 'shipley', name: 'Shipley Art Gallery', address: 'Prince Consort Road, Gateshead NE8 4JB', postcode: 'NE8 4JB', category: 'museum_gallery',
    longitude: -1.60059, latitude: 54.94997, position: { basis: 'OpenStreetMap way 60671882 (the gallery building), centre', precision: 'building' }, postcodeAt: [-1.600257, 54.950524],
    venueUrl: 'https://www.northeastmuseums.org.uk/shipley/visit/access-information', venueRead: true,
    summary: 'The gallery has a free, drop-in sensory space with no music, where the overhead lighting covers one area and can be switched off. It publishes colour and black-and-white floor maps covering lighting, noise and temperature. Gallery lighting is kept low for the paintings and textiles, and staff can help. There are no audio guides in the galleries, and fire alarms are audible bells. When checked, some sensory space closures were listed up to 16 December.',
    refuge: { status: 'present', note: 'A free, drop-in sensory space (a quiet room), listed as permanent: Tuesday to Friday 10am to 4pm and Saturday 10am to 5pm, with some closures listed up to 16 December.' },
    facilities: {
      accessible_toilet: F('present', 'Two on the ground floor, either side of the main entrance.'),
      baby_change: F('present', 'In both ground-floor accessible toilets.'),
      seating: F('present', 'In each gallery.'),
      step_free: F('present', 'The galleries are reached by a ramp and level-access doors. The main entrance itself has four steps.'),
      staff_awareness: F('present', 'Staff take core training that includes disability awareness. Autism and dementia training are not stated.'),
      assistance_dogs: F('present', 'Welcome. The front desk can provide water.'),
    },
    sources: [
      { url: 'https://www.northeastmuseums.org.uk/shipley/visit/access-information', supports: 'summary, facilities, address (page updated February 2026)' },
      { url: 'https://www.northeastmuseums.org.uk/shipley/whats-on/sensory-space', supports: 'sensory space, opening days, closure notice' },
    ],
    unreadable: [],
    gaps: ['Standard toilets, ear defenders, headphones and quiet hours are not published.', 'The floor maps were linked but not read. The sensory space closure notice may be out of date or incomplete.'],
  },
];

// ---- Turning the places into database rows -------------------------------------------------------------------------------

/** Stable ids (so links shared with testers survive a re-seed); a different prefix from the fictional places. */
export const PILOT_ID_PREFIX = '10000000-0000-4000-8000-';
export const pilotId = (index: number): string => `${PILOT_ID_PREFIX}${(index + 1).toString(16).padStart(12, '0')}`;

/** Rows for the real places: published, community-labelled, with no observations, suggestions, corrections or staff identities. */
export function pilotFixtures(today: string): FixtureSet {
  const stamp = `${today}T12:00:00Z`;
  const locations: Row[] = [];
  const facilities: Row[] = [];
  const names: Record<string, string> = {};
  PILOT_PLACES.forEach((p, i) => {
    const id = pilotId(i);
    names[p.key] = id;
    locations.push({
      id, name: p.name, address: p.address, category: p.category, longitude: p.longitude, latitude: p.latitude,
      status: 'published', verification: 'community', operational_status: 'unknown', public_summary: p.summary,
      refuge_status: p.refuge.status, refuge_note: p.refuge.note, refuge_verified_on: p.refuge.status === 'unknown' ? null : PILOT_CHECKED_ON,
      official_approval_by: null, official_approval_at: null, official_approval_note: null, official_obs_1: null, official_obs_2: null,
      venue_url: p.venueUrl, venue_checked_on: p.venueRead ? PILOT_CHECKED_ON : null,
      created_at: stamp, updated_at: stamp, version: 1, last_operation_id: null,
    });
    for (const f of FACILITY_IDS) {
      const x = p.facilities[f];
      const status = x?.status ?? 'unknown';
      const source = p.sources[0]?.url ?? '';
      facilities.push({ location_id: id, facility: f, status, detail: x?.detail ?? '', verified_on: status === 'unknown' ? null : PILOT_CHECKED_ON, source_note: status === 'unknown' ? null : `Venue page, read ${PILOT_CHECKED_ON}: ${source}`.slice(0, 300) });
    }
  });
  return { today, locations, facilities, observations: [], suggestions: [], corrections: [], names };
}

// ---- The source inventory (docs/PILOT_PLACES.md is generated from this, and a test keeps them in step) ---------------------

export function pilotInventoryMarkdown(): string {
  const lines: string[] = [
    '# Pilot places: sources and what is not verified',
    '',
    `Generated from \`scripts/lib/pilot-places.ts\`. Every sourced statement was read on **${PILOT_CHECKED_ON}**. This is the venue's own published information in our words: there are no ratings, visits, visitor reports or approvals, no place is marked officially verified, and anything a venue did not publish is shown as "not confirmed", never as absent. Do not edit this file by hand: change the data file and run \`npm run pilot:inventory\`.`,
    '',
    'Positions: OpenStreetMap contributors (ODbL), at the main entrance where the map marks exactly one, otherwise at the building or site centre, and cross-checked against the postcode position from postcodes.io (open data derived from OS and ONS data, OGL).',
    '',
  ];
  PILOT_PLACES.forEach((p, i) => {
    lines.push(`## ${i + 1}. ${p.name}`, '', `- Address: ${p.address}`, `- Position: ${p.latitude}, ${p.longitude} (${p.position.precision}). ${p.position.basis}.`);
    lines.push(`- Venue link shown to visitors: ${p.venueUrl ?? 'none'}${p.venueUrl && !p.venueRead ? ' (link only: the page could not be read)' : ''}`);
    lines.push('- Pages read:');
    for (const s of p.sources) lines.push(`  - ${s.url}: ${s.supports}`);
    if (p.unreadable.length > 0) {
      lines.push('- Pages that could not be read:');
      for (const u of p.unreadable) lines.push(`  - ${u.url}: ${u.why}`);
    }
    lines.push('- Not published or not verified:');
    for (const g of p.gaps) lines.push(`  - ${g}`);
    lines.push('');
  });
  return `${lines.join('\n')}`;
}

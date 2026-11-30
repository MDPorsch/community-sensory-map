-- Proposed D1/SQLite initial migration. Validate with local Wrangler before deployment.
PRAGMA foreign_keys = ON;
CREATE TABLE locations (
 id TEXT PRIMARY KEY, name TEXT NOT NULL CHECK(length(name) BETWEEN 2 AND 120),
 address TEXT NOT NULL CHECK(length(address) BETWEEN 3 AND 240),
 category TEXT NOT NULL CHECK(category IN ('library','park_garden','museum_gallery','cafe_restaurant','shopping','community_centre','leisure','transport','other')),
 longitude REAL CHECK(longitude BETWEEN -180 AND 180), latitude REAL CHECK(latitude BETWEEN -90 AND 90),
 status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','archived')),
 verification TEXT NOT NULL DEFAULT 'community' CHECK(verification IN ('community','official')),
 operational_status TEXT NOT NULL DEFAULT 'unknown' CHECK(operational_status IN ('open','temporarily_closed','unknown')),
 public_summary TEXT NOT NULL DEFAULT '' CHECK(length(public_summary)<=700),
 refuge_status TEXT NOT NULL DEFAULT 'unknown' CHECK(refuge_status IN ('present','absent','unknown')),
 refuge_note TEXT NOT NULL DEFAULT '' CHECK(length(refuge_note)<=300), refuge_verified_on TEXT,
 official_approval_by TEXT, official_approval_at TEXT, official_approval_note TEXT,
 official_obs_1 TEXT, official_obs_2 TEXT,
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1 CHECK(version>=1),
 CHECK(status!='published' OR (longitude IS NOT NULL AND latitude IS NOT NULL)),
 CHECK(verification!='official' OR (official_approval_by IS NOT NULL AND official_approval_at IS NOT NULL AND official_obs_1 IS NOT NULL AND official_obs_2 IS NOT NULL AND official_obs_1<>official_obs_2))
);
CREATE INDEX locations_discovery ON locations(status,name);
CREATE TABLE observations (
 id TEXT PRIMARY KEY, location_id TEXT NOT NULL REFERENCES locations(id) ON DELETE RESTRICT,
 source TEXT NOT NULL CHECK(source IN ('community','official')),
 framework_version TEXT NOT NULL, visit_date TEXT NOT NULL,
 time_band TEXT NOT NULL CHECK(time_band IN ('morning','midday','afternoon','evening','late','unknown')),
 weather TEXT NOT NULL DEFAULT '' CHECK(length(weather)<=100), unusual_conditions TEXT NOT NULL DEFAULT '' CHECK(length(unusual_conditions)<=300),
 sound_level INTEGER CHECK(typeof(sound_level)='integer' AND sound_level BETWEEN 1 AND 5 OR sound_level IS NULL),
 sound_predictability INTEGER CHECK(typeof(sound_predictability)='integer' AND sound_predictability BETWEEN 1 AND 5 OR sound_predictability IS NULL),
 lighting_level INTEGER CHECK(typeof(lighting_level)='integer' AND lighting_level BETWEEN 1 AND 5 OR lighting_level IS NULL),
 lighting_quality INTEGER CHECK(typeof(lighting_quality)='integer' AND lighting_quality BETWEEN 1 AND 5 OR lighting_quality IS NULL),
 crowd_level INTEGER CHECK(typeof(crowd_level)='integer' AND crowd_level BETWEEN 1 AND 5 OR crowd_level IS NULL),
 smell INTEGER CHECK(typeof(smell)='integer' AND smell BETWEEN 1 AND 5 OR smell IS NULL),
 visual_stimulation INTEGER CHECK(typeof(visual_stimulation)='integer' AND visual_stimulation BETWEEN 1 AND 5 OR visual_stimulation IS NULL),
 exit_refuge INTEGER CHECK(typeof(exit_refuge)='integer' AND exit_refuge BETWEEN 1 AND 5 OR exit_refuge IS NULL),
 notes_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(notes_json) AND json_type(notes_json)='object'),
 facilities_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(facilities_json) AND json_type(facilities_json)='object'),
 general_note TEXT NOT NULL DEFAULT '' CHECK(length(general_note)<=500),
 mode TEXT NOT NULL CHECK(mode IN ('quick','detailed')),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','withdrawn')),
 assessor_id TEXT, reviewer_id TEXT, reviewed_at TEXT, review_reason TEXT, public_note TEXT NOT NULL DEFAULT '' CHECK(length(public_note)<=700),
 request_id TEXT UNIQUE, payload_hash TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1 CHECK(version>=1),
 CHECK(sound_level IS NOT NULL OR sound_predictability IS NOT NULL OR lighting_level IS NOT NULL OR lighting_quality IS NOT NULL OR crowd_level IS NOT NULL OR smell IS NOT NULL OR visual_stimulation IS NOT NULL OR exit_refuge IS NOT NULL),
 CHECK((source='official' AND assessor_id IS NOT NULL AND mode='detailed' AND time_band<>'unknown') OR (source='community' AND assessor_id IS NULL)),
 CHECK(status<>'approved' OR (reviewer_id IS NOT NULL AND reviewed_at IS NOT NULL)),
 CHECK(source<>'official' OR reviewer_id IS NULL OR reviewer_id<>assessor_id)
);
CREATE INDEX obs_read ON observations(location_id,status,source,framework_version,visit_date,time_band);
CREATE INDEX obs_queue ON observations(status,created_at,id);
CREATE TABLE facilities (
 location_id TEXT NOT NULL REFERENCES locations(id) ON DELETE RESTRICT,
 facility TEXT NOT NULL CHECK(facility IN ('accessible_toilet','standard_toilet','baby_change','seating','step_free','quiet_hours','staff_awareness','assistance_dogs','headphones_ok')),
 status TEXT NOT NULL DEFAULT 'unknown' CHECK(status IN ('present','absent','unknown')),
 detail TEXT NOT NULL DEFAULT '' CHECK(length(detail)<=300), verified_on TEXT, source_note TEXT CHECK(length(source_note)<=300),
 PRIMARY KEY(location_id,facility)
);
CREATE TABLE suggestions (
 id TEXT PRIMARY KEY, name TEXT NOT NULL CHECK(length(name) BETWEEN 2 AND 120), address TEXT NOT NULL CHECK(length(address) BETWEEN 3 AND 240), category TEXT NOT NULL CHECK(category IN ('library','park_garden','museum_gallery','cafe_restaurant','shopping','community_centre','leisure','transport','other')),
 longitude REAL CHECK(longitude BETWEEN -180 AND 180), latitude REAL CHECK(latitude BETWEEN -90 AND 90),
 note TEXT NOT NULL DEFAULT '' CHECK(length(note)<=500), status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','withdrawn')),
 resulting_location_id TEXT REFERENCES locations(id), reviewer_id TEXT, reviewed_at TEXT, review_reason TEXT,
 request_id TEXT NOT NULL UNIQUE, payload_hash TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1 CHECK(version>=1),
 CHECK((longitude IS NULL)=(latitude IS NULL)), CHECK(status<>'approved' OR (resulting_location_id IS NOT NULL AND reviewer_id IS NOT NULL AND reviewed_at IS NOT NULL))
);
CREATE INDEX suggestion_queue ON suggestions(status,created_at,id);
CREATE TABLE corrections (
 id TEXT PRIMARY KEY, location_id TEXT NOT NULL REFERENCES locations(id) ON DELETE RESTRICT,
 field TEXT NOT NULL CHECK(field IN ('address','coordinates','closure','facility','sensory','privacy','other')),
 note TEXT NOT NULL CHECK(length(note) BETWEEN 3 AND 500),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','withdrawn')),
 reviewer_id TEXT, reviewed_at TEXT, review_reason TEXT,
 request_id TEXT NOT NULL UNIQUE, payload_hash TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1 CHECK(version>=1),
 CHECK(status<>'approved' OR (reviewer_id IS NOT NULL AND reviewed_at IS NOT NULL))
);
CREATE INDEX correction_queue ON corrections(status,created_at,id);
CREATE TABLE moderation_log (
 id INTEGER PRIMARY KEY AUTOINCREMENT, entity_type TEXT NOT NULL CHECK(entity_type IN ('observation','suggestion','correction','location','facility','settings')),
 entity_id TEXT NOT NULL, action TEXT NOT NULL, actor_id TEXT NOT NULL, reason_code TEXT NOT NULL,
 created_at TEXT NOT NULL, entity_version INTEGER NOT NULL
);
CREATE INDEX moderation_lookup ON moderation_log(entity_type,entity_id,created_at);
-- Never store raw IPs. Counters expire promptly; day is UTC YYYY-MM-DD.
CREATE TABLE rate_counters (bucket TEXT NOT NULL, day TEXT NOT NULL, count INTEGER NOT NULL CHECK(count>=0), PRIMARY KEY(bucket,day));
-- Single settings row; emergency pause independent of deployments, defaults to paused.
CREATE TABLE intake_settings (id INTEGER PRIMARY KEY CHECK(id=1), paused INTEGER NOT NULL DEFAULT 1 CHECK(paused IN (0,1)), updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1);
INSERT INTO intake_settings(id,paused,updated_at,updated_by) VALUES(1,1,'1970-01-01T00:00:00Z','migration');
-- CAS operation markers let guarded D1 batches write audit rows only for the winning mutation.
ALTER TABLE locations ADD COLUMN last_operation_id TEXT;
ALTER TABLE observations ADD COLUMN last_operation_id TEXT;
ALTER TABLE suggestions ADD COLUMN last_operation_id TEXT;
ALTER TABLE corrections ADD COLUMN last_operation_id TEXT;
ALTER TABLE intake_settings ADD COLUMN last_operation_id TEXT;
ALTER TABLE moderation_log ADD COLUMN operation_id TEXT;
CREATE UNIQUE INDEX moderation_operation ON moderation_log(operation_id,entity_type,entity_id,action);

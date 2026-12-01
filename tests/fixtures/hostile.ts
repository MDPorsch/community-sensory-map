// FICTIONAL hostile-looking data: a PUBLISHED place whose name, address and summary look like markup and
// attribute injection. It must always be rendered as inert text. Only ever inserted into throw-away test databases.
export const HOSTILE_ID = 'ffffffff-ffff-4fff-8fff-ffffffffffff';

export const HOSTILE_SQL = `
INSERT INTO locations (id, name, address, category, longitude, latitude, status, verification, operational_status, public_summary, refuge_status, refuge_note, created_at, updated_at, version)
VALUES ('${HOSTILE_ID}', '<img src=x onerror=alert(1)> & "Quotes"', '" onmouseover="alert(2)" x=''', 'other', -29.5, 10.5, 'published', 'community', 'unknown', '<script>alert(3)</script>', 'unknown', '', '2026-11-01T10:00:00Z', '2026-11-01T10:00:00Z', 1);
INSERT INTO facilities (location_id, facility) VALUES ('${HOSTILE_ID}', 'seating');
`;

-- Where a place's published information came from (owner decision, 2 Dec 2026: "two optional columns").
-- Both are NULL for places whose information comes only from visits (every fictional and test place). The venue's own page
-- is shown as a quiet link beside "Information from the venue, checked <date>". They never carry ratings or assessments.
-- (IS, not =: date() of an impossible date is NULL, and a CHECK that evaluates to NULL passes.)
ALTER TABLE locations ADD COLUMN venue_url TEXT CHECK(venue_url IS NULL OR (venue_url LIKE 'https://%' AND length(venue_url) <= 300 AND venue_url NOT GLOB '*[ <>"'']*'));
ALTER TABLE locations ADD COLUMN venue_checked_on TEXT CHECK(venue_checked_on IS NULL OR (length(venue_checked_on) = 10 AND date(venue_checked_on) IS venue_checked_on));

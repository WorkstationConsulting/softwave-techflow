-- Adds an N/A option to Check-In priority, for units that genuinely don't
-- have a shipping priority yet (or ever) at intake time.
ALTER TABLE service_requests DROP CONSTRAINT service_requests_priority_check;
ALTER TABLE service_requests ADD CONSTRAINT service_requests_priority_check
  CHECK (priority IN ('regular','2_day','overnight','early_am_overnight','pickup','n_a'));

-- Cartridges present at intake, captured on the Check-In form -- distinct
-- from cartridges_sent (already existed, set at Final QC/ship-out time).
-- Same free-text shape as its sibling ("2 Blue, 1 Clear" style), not a
-- bare number, for consistency with how cartridge counts are already
-- recorded everywhere else in the app.
ALTER TABLE service_requests ADD COLUMN cartridges_received TEXT;

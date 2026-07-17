-- App Type on a priority alert, mirroring the Check-In requirement --
-- conditionally required client-side (only when an Applicator SN is also
-- entered, since a priority call can legitimately come in before staff
-- know which specific unit is involved).
ALTER TABLE priority_alerts ADD COLUMN app_type TEXT;

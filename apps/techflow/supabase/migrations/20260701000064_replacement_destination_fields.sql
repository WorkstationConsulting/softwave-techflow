-- Phase 3 of Isaac's 2026-09-08 "Final Service Event, Billing, Final QC
-- & Ad-Hoc Logic" redesign (§7 -- Replacement / App Not Here must carry
-- a structured destination customer, not free text).
--
-- "Clinic You're Using To Replace" was free text embedded in tech_notes
-- ("Used to replace: <clinic> · Work done: <label>", regex-extracted for
-- display/export by replacementClinicFrom) -- real spelling variants,
-- no SWID/doctor captured at all. These 3 columns store the real
-- snapshot once a tech picks an actual customer via the existing
-- clinic-name-suggestion autocomplete (suggestClinicNames/
-- fillClinicSuggestion), same lookup Check-In already uses. Stored on
-- the TRT Stock unit's own job record -- same place the free-text
-- marker already lives, not a new table (that's a bigger later phase).
-- The free-text tech_notes marker stays too (Client History's timeline
-- only ever renders tech_notes, so it's still what makes this show up
-- there) -- these are additive, not a replacement for that.
ALTER TABLE service_requests
  ADD COLUMN IF NOT EXISTS destination_swid integer,
  ADD COLUMN IF NOT EXISTS destination_clinic_name text,
  ADD COLUMN IF NOT EXISTS destination_doctor text;

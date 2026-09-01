-- Client-requested (2026-09-01 call): Active Jobs already collects El_Pos
-- (Recharge Sheet Reference Drive §12) for REFURB/REPAIR-REFURB, but not
-- Electrode Serial/Remaining Shots (section 2) or the other two Reference
-- Drive readings (section 8) -- these get added here as required fields
-- too, and Transfer to Final QC will auto-create the Leithan recharge
-- handoff using all five, so the tech never has to separately visit the
-- Recharge Sheet screen for a plain refurb.
ALTER TABLE service_requests
  ADD COLUMN IF NOT EXISTS electrode_serial text,
  ADD COLUMN IF NOT EXISTS shots_remaining_l10 text,
  ADD COLUMN IF NOT EXISTS shots_remaining_l16 text,
  ADD COLUMN IF NOT EXISTS ref_drive_110 text,
  ADD COLUMN IF NOT EXISTS ref_drive_1116 text;

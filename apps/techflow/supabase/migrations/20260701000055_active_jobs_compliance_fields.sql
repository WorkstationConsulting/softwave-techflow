-- Client-requested (2026-09-02 call): the Recharge Sheet's Compliance
-- Items section (Cleaning/Function Check/Cartridge/Testing-Calibration/
-- Packaging-Shipping) added to the bottom of Active Jobs for REFURB/
-- REPAIR-REFURB, real checkboxes a tech actually sets -- not the
-- default-true fallback added two days ago (that stays as the fallback
-- for jobs with no real data at all, e.g. Leithan generating with no
-- handoff, TRT Stock direct-generate).
ALTER TABLE service_requests
  ADD COLUMN IF NOT EXISTS compliance_cleaning boolean,
  ADD COLUMN IF NOT EXISTS compliance_function_check boolean,
  ADD COLUMN IF NOT EXISTS compliance_cartridge boolean,
  ADD COLUMN IF NOT EXISTS compliance_testing boolean,
  ADD COLUMN IF NOT EXISTS compliance_packaging boolean;

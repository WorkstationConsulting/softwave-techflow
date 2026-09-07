-- Client-requested (2026-09-07, billing export spec): "Preserve both
-- requested_priority and actual_shipping_type" -- service_requests.priority
-- is legitimately overwritten by Leithan's real Final QC shipping
-- selection at pass time (see case 'final_qc', patch.priority), which is
-- correct for the export's Shipping Type column, but it means the
-- ORIGINAL intake request is silently lost the moment that happens.
-- requested_priority is a separate, never-overwritten snapshot of what
-- was actually requested at check-in.
ALTER TABLE service_requests
  ADD COLUMN IF NOT EXISTS requested_priority TEXT;

-- Best-effort backfill for existing rows: the current priority value is
-- the closest available approximation (either it's still the real intake
-- value, for anything that hasn't been through Final QC yet, or it's
-- already been overwritten by a real QC selection and the true original
-- is unrecoverable). Not invented data -- explicitly the same value
-- that's already on file, just copied into the new column so nothing
-- reads as blank going forward.
UPDATE service_requests SET requested_priority = priority WHERE requested_priority IS NULL;

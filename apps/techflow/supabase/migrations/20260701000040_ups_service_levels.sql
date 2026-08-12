-- Leithan's Final QC "Priority Override" dropdown now offers the exact UPS
-- service levels shown in her actual shipping tool (client screenshot,
-- 2026-08-12), not just the simplified 4-option set used at intake. Four
-- of those levels already map onto existing values (Next Day Air Early ->
-- early_am_overnight, Next Day Air -> overnight, 2nd Day Air -> 2_day,
-- Pickup -> pickup); these three don't have an equivalent yet.
ALTER TABLE public.service_requests DROP CONSTRAINT IF EXISTS service_requests_priority_check;
ALTER TABLE public.service_requests ADD CONSTRAINT service_requests_priority_check
  CHECK (priority = ANY (ARRAY[
    'regular','2_day','overnight','early_am_overnight','pickup','n_a',
    'next_day_air_saver','ups_ground','three_day_select'
  ]));

-- Adds Saturday Delivery as a selectable priority (client request,
-- 2026-08-13) -- "Regular" is being dropped from the picker options
-- (see index.html) but its DB value/CHECK entry is left in place since
-- existing records still use it; only new selections stop offering it.
ALTER TABLE public.service_requests DROP CONSTRAINT IF EXISTS service_requests_priority_check;
ALTER TABLE public.service_requests ADD CONSTRAINT service_requests_priority_check
  CHECK (priority = ANY (ARRAY[
    'regular','2_day','overnight','early_am_overnight','pickup','n_a',
    'next_day_air_saver','ups_ground','three_day_select','saturday_delivery'
  ]));

-- URGENT FIX: this morning's go-live data wipe (see README "clear all
-- data" note) truncated public.customers along with everything else, not
-- realizing 3 of its rows were load-bearing system sentinels the app code
-- depends on via hardcoded literals, not real transactional data:
--   swid=1    "(Unlogged — no SWID on check-in)" -- check_in's `swid || 1`
--             fallback for any check-in without a real SWID (very common
--             on Ad-Hoc Entry, where SWID is optional). Without this row,
--             service_requests.swid's FK to customers(swid) fails with a
--             23503 on every such check-in -- broke check-in entirely for
--             any tech not entering a SWID, day one of go-live.
--   swid=0    "TRT Stock" -- hardcoded in sortTriageRow's RTS destination
--             (current_customer_swid:0).
--   swid=9999 "MTS Hold" -- the MTS-hold counterpart.
-- Restored verbatim from the pre-wipe backup
-- (db_backup_golive_20260729_081340/customers.json).
INSERT INTO public.customers (swid, clinic_name, account_type, status)
VALUES
  (0, 'TRT Stock', 'trt_stock', 'active'),
  (9999, 'MTS Hold', 'mts_hold', 'active'),
  (1, '(Unlogged — no SWID on check-in)', 'clinic', 'active')
ON CONFLICT (swid) DO NOTHING;

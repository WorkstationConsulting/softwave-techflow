-- Client-requested (2026-08-15 call): let Important Spreadsheet entries be
-- moved to a specific date -- e.g. one that misses the 2:30 PM daily
-- cutoff and needs to roll to the next day's sheet. Backfilled to each
-- existing row's created_at date so nothing changes for entries that never
-- get moved; new rows default to today.
ALTER TABLE public.priority_alerts ADD COLUMN IF NOT EXISTS scheduled_date DATE NOT NULL DEFAULT CURRENT_DATE;
UPDATE public.priority_alerts SET scheduled_date = created_at::date;

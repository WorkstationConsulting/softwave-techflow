-- Rollback for 99: removes the row highlights table (and the colours in it). Nothing else depends on it.
BEGIN;
DROP TABLE IF EXISTS public.row_highlights;
COMMIT;

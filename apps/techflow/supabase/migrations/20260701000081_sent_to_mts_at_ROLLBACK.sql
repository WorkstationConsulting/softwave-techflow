-- Rollback for 20260701000081_sent_to_mts_at.sql
--
-- Drops the column and everything in it, including anything the backfill wrote.
-- Nothing else depends on it: no index, no constraint, no view, no trigger, and
-- no other column was altered. The app tolerates the column being absent and
-- falls back to sorting on the check-in date, so running this does not break a
-- deployed front end -- it only takes the MTS sort back to how it behaved
-- before 2026-09-29.
--
-- Safe to run more than once.
ALTER TABLE public.service_requests
  DROP COLUMN IF EXISTS sent_to_mts_at;

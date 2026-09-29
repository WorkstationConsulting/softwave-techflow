-- Client-requested (2026-09-29 call, Isaac): My History should sort by when a
-- unit was sent to MTS.
--
--   "it's not assorted according to the date you sent to MTS. Because I sent
--    something to MTS today, but it's not showing."
--
-- That date has never been recorded anywhere:
--   * service_requests.sent_to_mts is a BOOLEAN -- it records THAT a unit went,
--     not when.
--   * mts_events has the right field (sent_at), but the table is empty and no
--     service_requests row links to it. It was built and never wired up.
--   * updated_at does NOT move when a unit goes to MTS. Checked on live rows:
--     only 19 of 52 units at MTS have updated_at later than checked_in_at, and
--     SW-2744 went to MTS on 28 Sep while its updated_at still reads 23 Sep.
--
-- So there is genuinely nothing to sort on, and the app cannot answer Isaac's
-- question until this column exists.
--
-- Additive and safe on the shared database: one nullable column, no default to
-- compute, no backfill in this file, no index, no existing column touched, no
-- constraint. Every existing row stays valid the instant it runs (the column is
-- simply NULL for them). The historical values are filled in separately by
-- 20260701000081_sent_to_mts_at_BACKFILL.sql, which is deliberately a separate
-- file so the column can go in without also rewriting 41 rows in the same
-- breath.
--
-- The front end tolerates the column being absent or NULL -- it falls back to
-- the existing behaviour -- so this can be run before or after the deploy.
-- The existing service_requests policy (authenticated_softwavetrt, ALL) already
-- covers reads and writes to it.
ALTER TABLE public.service_requests
  ADD COLUMN IF NOT EXISTS sent_to_mts_at timestamptz;

COMMENT ON COLUMN public.service_requests.sent_to_mts_at IS
  'When this unit was sent to MTS Germany. NULL if it never went, or if it went before 2026-09-29 and no audit_log entry survives to backfill from. Set by the app at the moment the job is saved as REPAIR-SENT TO MTS.';

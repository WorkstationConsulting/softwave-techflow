-- Client-requested (2026-09-08, later call): a new "Waiting for
-- Replacement" section on Active Jobs, visually separated from both the
-- normal claimed-work list and the existing Backlog tab. Fully replaces
-- Backlog as the destination for the two cases it applies to (confirmed
-- with Tobiloba): Outcome = Replacement/Replacement For App Not Here or
-- Sent to MTS, saved without a replacement SN on hand yet, via a new
-- "Don't have it yet" action instead of the existing hard "Replacement
-- SN required" block.
--
-- A real, distinct status value rather than overloading 'backlog' with
-- implicit sub-classification logic -- Backlog already has its own
-- tab/search/behaviors, and inferring "is this backlog row actually a
-- waiting-for-replacement one" from work_done/replacement_sn combinations
-- everywhere Backlog is read would be exactly the kind of fragile,
-- easy-to-miss-a-spot change Isaac explicitly asked to avoid ("don't
-- bring more bugs or complications").

BEGIN;

ALTER TABLE service_requests DROP CONSTRAINT service_requests_status_check;
ALTER TABLE service_requests ADD CONSTRAINT service_requests_status_check
  CHECK (status = ANY (ARRAY[
    'checked_in','in_progress','pending_qc','pending_room_qc','pending_final_qc',
    'failed_qc','pending_shipping','shipped','voided','needs_sorting','out_of_order',
    'stocked','backlog','credit_hold','to_mts','returned_from_mts',
    'waiting_replacement'
  ]));

COMMIT;

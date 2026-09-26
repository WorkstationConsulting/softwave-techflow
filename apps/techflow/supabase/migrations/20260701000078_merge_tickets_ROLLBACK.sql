-- Undo for 20260701000078_merge_tickets.sql.
--
-- Safe to run only while no row is actually merged. The first statement is a
-- guard, not a formality: narrowing the CHECK while a 'merged' row exists
-- fails, and that failure is the correct outcome -- unmerge those tickets
-- first (set status back to what they were and clear the three columns),
-- then run this.

BEGIN;

DO $$
DECLARE n integer;
BEGIN
  SELECT count(*) INTO n FROM service_requests WHERE status = 'merged' OR merged_into_request_id IS NOT NULL;
  IF n > 0 THEN
    RAISE EXCEPTION 'Refusing to roll back: % ticket(s) are merged. Unmerge them first.', n;
  END IF;
END $$;

DROP INDEX IF EXISTS idx_service_requests_merged_into;
ALTER TABLE service_requests DROP CONSTRAINT IF EXISTS service_requests_merge_check;
ALTER TABLE service_requests DROP COLUMN IF EXISTS merged_by;
ALTER TABLE service_requests DROP COLUMN IF EXISTS merged_at;
ALTER TABLE service_requests DROP COLUMN IF EXISTS merged_into_request_id;

ALTER TABLE service_requests DROP CONSTRAINT IF EXISTS service_requests_status_check;
ALTER TABLE service_requests ADD CONSTRAINT service_requests_status_check CHECK (
  status = ANY (ARRAY[
    'checked_in','in_progress','pending_qc','pending_room_qc','pending_final_qc',
    'failed_qc','pending_shipping','shipped','voided','needs_sorting','out_of_order',
    'stocked','backlog','credit_hold','to_mts','returned_from_mts','waiting_replacement'
  ])
);

COMMIT;

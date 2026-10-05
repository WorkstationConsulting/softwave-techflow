-- Undo 85. Run ONLY when no unit is sitting in waiting_carts (send or move them first), or the constraint cannot be restored.
BEGIN;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM service_requests WHERE status = 'waiting_carts') THEN
    RAISE EXCEPTION 'Units are still waiting on carts: send them to Final QC first';
  END IF;
END $$;
ALTER TABLE service_requests DROP CONSTRAINT IF EXISTS service_requests_status_check;
ALTER TABLE service_requests ADD CONSTRAINT service_requests_status_check CHECK (status = ANY (ARRAY[
  'checked_in','in_progress','pending_qc','pending_room_qc','pending_final_qc','failed_qc','pending_shipping','shipped',
  'voided','needs_sorting','out_of_order','stocked','backlog','credit_hold','to_mts','returned_from_mts',
  'waiting_replacement','merged']::text[]));
ALTER TABLE service_requests
  DROP COLUMN IF EXISTS waiting_carts_at, DROP COLUMN IF EXISTS waiting_carts_by,
  DROP COLUMN IF EXISTS carts_released_at, DROP COLUMN IF EXISTS carts_released_by;
COMMIT;

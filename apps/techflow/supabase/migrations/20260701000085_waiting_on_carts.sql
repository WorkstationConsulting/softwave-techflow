-- 85: "Waiting on carts" (Isaac 2026-10-05).
-- A technician finishes a service but the unit stays at their station until a cart is available, so it used to show
-- in Final QC under the day the service was finished instead of the day it was brought out.
-- Purely additive: four new columns and one new allowed status value. No existing row changes, no trigger touched.
--   waiting_carts_at / waiting_carts_by : when and who marked "Service completed: waiting on carts"
--   carts_released_at / carts_released_by: when and who sent it on to Final QC (this is the date Final QC shows)
-- work_completed_at is unchanged in meaning: the day the technician finished the service.
BEGIN;

ALTER TABLE service_requests
  ADD COLUMN IF NOT EXISTS waiting_carts_at  timestamptz,
  ADD COLUMN IF NOT EXISTS waiting_carts_by  uuid,
  ADD COLUMN IF NOT EXISTS carts_released_at timestamptz,
  ADD COLUMN IF NOT EXISTS carts_released_by uuid;

ALTER TABLE service_requests DROP CONSTRAINT IF EXISTS service_requests_status_check;
ALTER TABLE service_requests ADD CONSTRAINT service_requests_status_check CHECK (status = ANY (ARRAY[
  'checked_in','in_progress','pending_qc','pending_room_qc','pending_final_qc','failed_qc','pending_shipping','shipped',
  'voided','needs_sorting','out_of_order','stocked','backlog','credit_hold','to_mts','returned_from_mts',
  'waiting_replacement','merged','waiting_carts']::text[]));

COMMIT;

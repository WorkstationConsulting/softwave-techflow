-- Merge ticket A into ticket B.
--
-- Client-requested 2026-09-25 (Isaac): "i think the fix will me being able to
-- merge ticket a to ticket b so it doesnt generate a duplicate record."
--
-- The duplicate this closes: a unit is checked in, then a second ticket ships
-- it (usually a replacement route), and the first ticket is stranded forever
-- at pending_final_qc -- inflating the Final QC board and the backlog. Isaac
-- was explicit that these must NOT be voided: the history stays, the ticket
-- just stops being open work.
--
-- Additive and reversible:
--   * widening a CHECK changes nothing until a row uses the new value;
--   * the three new columns are nullable with no default.
-- Both KPI functions that read service_requests.status use allow-lists
-- (kpi_capture_backlog_snapshot: status IN ('checked_in','stocked',
-- 'needs_sorting','credit_hold'); kpi_period_summary: status = 'shipped'),
-- so 'merged' drops out of the backlog and throughput numbers on its own
-- with no change to either function.

BEGIN;

ALTER TABLE service_requests DROP CONSTRAINT IF EXISTS service_requests_status_check;
ALTER TABLE service_requests ADD CONSTRAINT service_requests_status_check CHECK (
  status = ANY (ARRAY[
    'checked_in','in_progress','pending_qc','pending_room_qc','pending_final_qc',
    'failed_qc','pending_shipping','shipped','voided','needs_sorting','out_of_order',
    'stocked','backlog','credit_hold','to_mts','returned_from_mts','waiting_replacement',
    'merged'
  ])
);

ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS merged_into_request_id text;
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS merged_at timestamptz;
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS merged_by uuid;

-- A ticket cannot be merged into itself, and a merged ticket must say where
-- it went. Nothing else in the table is constrained by this.
ALTER TABLE service_requests DROP CONSTRAINT IF EXISTS service_requests_merge_check;
ALTER TABLE service_requests ADD CONSTRAINT service_requests_merge_check CHECK (
  (merged_into_request_id IS NULL AND status <> 'merged')
  OR (merged_into_request_id IS NOT NULL AND merged_into_request_id <> request_id)
);

CREATE INDEX IF NOT EXISTS idx_service_requests_merged_into
  ON service_requests (merged_into_request_id)
  WHERE merged_into_request_id IS NOT NULL;

COMMIT;

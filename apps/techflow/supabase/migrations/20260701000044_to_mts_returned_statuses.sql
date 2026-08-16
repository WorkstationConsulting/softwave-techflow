-- Client-requested (2026-08-16, follow-up answer): two new Backlog
-- categories -- "To MTS" (any job sent to MTS lands in this log instead of
-- going through the normal Done -> Pending Final QC pipeline) and "Returned
-- from MTS" (a scan-based check-in that moves a To MTS unit back once it's
-- physically returned).
ALTER TABLE public.service_requests DROP CONSTRAINT IF EXISTS service_requests_status_check;
ALTER TABLE public.service_requests ADD CONSTRAINT service_requests_status_check
  CHECK (status IN (
    'checked_in','in_progress','pending_qc','pending_room_qc','pending_final_qc',
    'failed_qc','pending_shipping','shipped','voided',
    'needs_sorting','out_of_order','stocked','backlog','credit_hold',
    'to_mts','returned_from_mts'
  ));

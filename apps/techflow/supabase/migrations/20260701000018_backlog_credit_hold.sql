-- Widen the status enum for two new dispositions:
-- 'backlog' -- where Taylor's "Grab" click now diverts a Ready Queue unit,
-- instead of claiming it under her own name (her job is check-in/triage,
-- not hands-on repair). Held until manually re-sorted back into the Ready
-- Queue, same pattern as 'out_of_order' already uses.
-- 'credit_hold' -- a 5th triage disposition alongside Refurb/Repair/RTS/OOO
-- on the Needs Sorting grid.
ALTER TABLE service_requests DROP CONSTRAINT service_requests_status_check;
ALTER TABLE service_requests ADD CONSTRAINT service_requests_status_check
  CHECK (status IN (
    'checked_in','in_progress','pending_qc','pending_room_qc','pending_final_qc',
    'failed_qc','pending_shipping','shipped','voided',
    'needs_sorting','out_of_order','stocked','backlog','credit_hold'
  ));

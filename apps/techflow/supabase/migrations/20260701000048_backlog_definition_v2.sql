-- Client-requested (2026-08-24, replacing the definition migration 47 just
-- fixed to match): "the 38 [everything Taylor's checked in, unshipped] --
-- but only count backlog, ooo, in progress, and what she's checked in
-- that needs sorting." A full redefinition, not additive -- TRT Stock/To
-- MTS/Credit Hold/plain Ready Queue are OUT (none of the four mentioned),
-- Backlog/Out of Order/In Progress are IN unconditionally, and Needs
-- Sorting counts only when Taylor is the one who checked it in (same
-- checked_in_by scoping Received Today already uses on the frontend).
-- Kept in sync with renderLiveRoom's currentBacklog / renderKpiDashboard's
-- kpiCurrentBacklog in index.html -- same formula, three places.
CREATE OR REPLACE FUNCTION kpi_capture_backlog_snapshot()
RETURNS VOID AS $$
BEGIN
  INSERT INTO backlog_snapshots (snapshot_date, backlog_count, captured_at)
  SELECT CURRENT_DATE, COUNT(*), NOW()
  FROM service_requests sr
  WHERE sr.status IN ('backlog','out_of_order','in_progress')
     OR (sr.status = 'needs_sorting' AND sr.checked_in_by = (SELECT user_id FROM users WHERE name = 'Taylor' LIMIT 1))
  ON CONFLICT (snapshot_date) DO UPDATE SET backlog_count = EXCLUDED.backlog_count, captured_at = NOW();
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions;
